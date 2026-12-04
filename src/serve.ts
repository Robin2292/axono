// 查看器的数据服务：构建、提供 /data/*（即 .axono/ 里的生成物）、监听源文件变化后重建，并通过 SSE 通知查看器
// axono view 和查看器的 Vite 开发服务器共用这个中间件
import { spawn } from "node:child_process";
import { watch, type FSWatcher } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { OUT_DIR, buildAll, buildViewerView, viewFileName } from "./build.js";
import { CONFIG_FILES } from "./parse.js";
import { checkProject } from "./check.js";
import { Model, ROOT } from "./model.js";
import { loadProject } from "./parse.js";
import { viewIds } from "./views.js";

export interface BuildStatus {
  version: string;
  errors: number;
  warnings: number;
  /** 有错误时不重写生成物，查看器继续显示上一次成功的版本 */
  messages: string[];
  at: string;
}

export interface DataServer {
  middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  rebuild: () => Promise<BuildStatus>;
  status: () => BuildStatus;
  close: () => void;
}

const TYPES: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
export const contentType = (file: string) => TYPES[path.extname(file)] ?? "application/octet-stream";

/**
 * 用什么命令打开一个文件：设了 AXONO_EDITOR 就用它（例如 `code`、`cursor -r`、`"/Applications/My Editor.app/x" -n`；
 * 按空格拆成命令和参数，带空格的部分用双引号括起来），否则用系统默认程序（macOS `open`，Windows `explorer.exe`，其余 `xdg-open`）。
 * 不经过 shell：文件名里的 `&`、`;` 之类不会被当成命令。Windows 上 `cmd /c start` 会解析文件名，所以不用它
 */
export function editorCommand(file: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): [string, string[]] {
  const custom = env.AXONO_EDITOR?.trim();
  if (custom) {
    const parts = [...custom.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
    const [cmd, ...args] = parts;
    return [cmd, [...args, file]];
  }
  if (platform === "darwin") return ["open", [file]];
  if (platform === "win32") return ["explorer.exe", [file]];
  return ["xdg-open", [file]];
}

/** 请求的 Host 是不是本机名字（挡 DNS rebinding：别的域名解析到 127.0.0.1 时 Host 是那个域名） */
export function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]" || name.endsWith(".localhost");
}

function openFile(file: string): Promise<void> {
  const [cmd, args] = editorCommand(file);
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** 把 URL 路径安全地映射到某个目录下的文件；越界返回 undefined */
export function safeJoin(root: string, urlPath: string): string | undefined {
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return undefined;
  }
  const full = path.resolve(root, `.${path.posix.normalize(`/${rel}`)}`);
  return full === root || full.startsWith(root + path.sep) ? full : undefined;
}

export async function createDataServer(
  projectDir: string,
  opts: { log?: (msg: string) => void; watch?: boolean; warmUp?: boolean; /** 测试用：替换"用编辑器打开文件" */ open?: (file: string) => Promise<void> } = {},
): Promise<DataServer> {
  const root = path.resolve(projectDir);
  const outDir = path.join(root, OUT_DIR);
  const log = opts.log ?? (() => {});
  const clients = new Set<ServerResponse>();
  let current: BuildStatus = { version: "", errors: 0, warnings: 0, messages: [], at: "" };
  let building: Promise<BuildStatus> | null = null;
  let pending = false;
  /** 当前成功构建的模型；视图按需从它计算 */
  let model: Model | null = null;
  let generation = 0;
  const computing = new Map<string, Promise<void>>();

  /** 视图按需计算：第一次请求时算布局并写文件，同一视图并发请求只算一次 */
  function ensureView(id: string): Promise<void> {
    const key = `${generation}:${id}`;
    let p = computing.get(key);
    if (!p) {
      const m = model!;
      const gen = generation;
      p = (async () => {
        const v = await buildViewerView(m, id);
        if (gen !== generation) return;
        await mkdir(path.join(outDir, "views"), { recursive: true });
        await writeFile(path.join(outDir, "views", viewFileName(id)), JSON.stringify(v));
      })();
      p.catch(() => computing.delete(key));
      computing.set(key, p);
    }
    return p;
  }

  /** 空闲时在后台按层级预热：根视图、顶层、再往下；重新构建后作废 */
  async function warmUp(gen: number) {
    if (!model) return;
    const m = model;
    const depth = (id: string) => (id === ROOT ? -1 : m.ancestors(id).length);
    const ids = viewIds(m).sort((a, b) => depth(a) - depth(b));
    const t0 = Date.now();
    for (const id of ids) {
      if (gen !== generation) return;
      await ensureView(id).catch(() => {});
      await new Promise((r) => setImmediate(r));
    }
    log(`laid out ${ids.length} views in ${Date.now() - t0} ms`);
  }

  async function doBuild(): Promise<BuildStatus> {
    const t0 = Date.now();
    const project = await loadProject(root);
    const r = checkProject(project);
    const messages = r.errors.slice(0, 20).map((i) => `${i.file ?? ""}${i.file ? ": " : ""}${i.message}`);
    if (r.errors.length === 0) {
      model = new Model(project);
      generation++;
      computing.clear();
      await buildAll(model, undefined, { views: false, viewer: false });
      const index = JSON.parse(await readFile(path.join(outDir, "index.json"), "utf8"));
      current = { version: index.version, errors: 0, warnings: r.warnings.length, messages: [], at: new Date().toISOString() };
      log(`built ${project.parts.size} parts in ${Date.now() - t0} ms (version ${current.version})`);
    } else {
      current = { ...current, errors: r.errors.length, warnings: r.warnings.length, messages, at: new Date().toISOString() };
      log(`${r.errors.length} error(s); keeping the last good build`);
    }
    const msg = `data: ${JSON.stringify(current)}\n\n`;
    for (const c of clients) c.write(msg);
    if (r.errors.length === 0 && opts.warmUp !== false) void warmUp(generation);
    return current;
  }

  /** 正在构建时又有变化：等这次结束再构建一次（合并多次保存） */
  function rebuild(): Promise<BuildStatus> {
    if (building) {
      pending = true;
      return building;
    }
    building = doBuild().finally(() => {
      building = null;
      if (pending) {
        pending = false;
        void rebuild();
      }
    });
    return building;
  }

  await rebuild();

  let watcher: FSWatcher | undefined;
  if (opts.watch !== false) {
    let timer: NodeJS.Timeout | undefined;
    watcher = watch(root, { recursive: true }, (_ev, file) => {
      const f = String(file ?? "");
      if (!f || f.startsWith(OUT_DIR) || f.startsWith("node_modules") || f.split(path.sep).some((s) => s.startsWith(".") && s !== ".")) return;
      if (!((CONFIG_FILES as readonly string[]).includes(f) || f.endsWith(".md"))) return;
      clearTimeout(timer);
      timer = setTimeout(() => void rebuild(), 120);
    });
  }

  const middleware: DataServer["middleware"] = (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write(`data: ${JSON.stringify(current)}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    // 在编辑器里打开部件的源文件（查看器卡片浮窗上的按钮）。只接受本机发来、Host 是本机名字、带自定义头的 POST：
    // 别的网页带不了这个头（跨域预检不会通过），换域名指向本机（DNS rebinding）会被 Host 挡下；也只能打开项目里已有部件的文件
    if (url.pathname === "/open") {
      if (req.method !== "POST" || req.headers["x-axono"] !== "1" || !LOOPBACK.has(req.socket.remoteAddress ?? "") || !isLocalHost(req.headers.host)) {
        res.writeHead(403).end();
        return;
      }
      const part = model?.parts.get(url.searchParams.get("id") ?? "");
      if (!part) {
        res.writeHead(404).end();
        return;
      }
      const file = path.join(root, part.file);
      (opts.open ?? openFile)(file).then(
        () => res.writeHead(204).end(),
        (e) => res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(String(e)),
      );
      return;
    }
    if (!url.pathname.startsWith("/data/")) return next();
    const rel = url.pathname.slice("/data/".length);
    const file = safeJoin(outDir, rel);
    if (!file) {
      res.writeHead(400).end();
      return;
    }
    // views/<id>.json 还没算过：现在算
    let ready: Promise<unknown> = Promise.resolve();
    const vm = /^views\/(.+)\.json$/.exec(decodeURIComponent(rel));
    if (vm && model && (vm[1] === ROOT || model.parts.has(vm[1])) && viewIds(model).includes(vm[1])) ready = ensureView(vm[1]);
    ready
      .then(() => stat(file))
      .then((st) => {
        if (!st.isFile()) throw new Error("not a file");
        return readFile(file);
      })
      .then((body) => {
        // 生成物带版本号请求，可以放心缓存；index.json 每次都要新的
        const cache = url.searchParams.has("v") ? "public, max-age=31536000, immutable" : "no-cache";
        const headers: Record<string, string> = { "content-type": contentType(file), "cache-control": cache, vary: "accept-encoding" };
        // JSON 压缩比很高（大项目的 index.json 约 1 MB → 100 KB 左右）
        if (body.length > 1024 && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
          headers["content-encoding"] = "gzip";
          res.writeHead(200, headers);
          res.end(gzipSync(body, { level: 6 }));
        } else {
          res.writeHead(200, headers);
          res.end(body);
        }
      })
      .catch(() => {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("not found");
      });
  };

  return {
    middleware,
    rebuild,
    status: () => current,
    close: () => {
      watcher?.close();
      for (const c of clients) c.end();
    },
  };
}
