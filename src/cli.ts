#!/usr/bin/env node
// 命令行：axono check | index | build | show <id>
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { parseArgs } from "node:util";
import { OUT_DIR, buildAll, writeIndex } from "./build.js";
import { type CheckResult, checkProject } from "./check.js";
import { l1, l2 } from "./lod.js";
import { Model } from "./model.js";
import { loadProject } from "./parse.js";
import { contentType, createDataServer, safeJoin } from "./serve.js";
import { viewerDistDir } from "./static-viewer.js";
import type { Issue } from "./types.js";

const USAGE = `Usage: axono <command> [options]

Commands:
  check [dir]                 Validate the project (spec §8). Exit 1 on errors.
  index [dir]                 Write .axono/index.json and index.md
  build [dir]                 Write index, views/, parts/ and a static viewer (.axono/viewer/index.html)
  show <id> [--lod 1|2]       Print a part at level L1 (default) or L2
  view [dir] [--port 4173]    Start the viewer at http://localhost:<port> and open it in the browser;
                              rebuilds and refreshes on save. --no-open: don't open the browser
                              (alias: serve)
  mcp [dir]                   MCP server over stdio for AI clients (dir defaults to $AXONO_PROJECT or .)

Options:
  -C, --project <dir>         Project folder (default: current folder)
  --section <heading>         With --lod 2: print only this "## " section
  --json                      Print JSON instead of text
  --force                     build/index: write output even when check has errors
  -h, --help                  Show this help
`;

function printIssues(r: CheckResult, root: string) {
  const line = (i: Issue) => {
    const where = [i.file, i.part && i.file && !i.file.endsWith(`/${i.part}.md`) ? `(${i.part})` : ""].filter(Boolean).join(" ");
    return `  ${i.severity === "error" ? "error  " : "warning"} ${where ? `${where}: ` : ""}${i.message}  [${i.code}]`;
  };
  for (const i of r.errors) console.log(line(i));
  for (const i of r.warnings) console.log(line(i));
  console.log(`${path.relative(process.cwd(), root) || "."}: ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      project: { type: "string", short: "C" },
      lod: { type: "string" },
      section: { type: "string" },
      json: { type: "boolean" },
      force: { type: "boolean" },
      port: { type: "string" },
      "no-open": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [cmd, arg] = positionals;
  if (values.help || !cmd) {
    console.log(USAGE);
    return cmd ? 0 : values.help ? 0 : 2;
  }

  if (cmd === "check" || cmd === "index" || cmd === "build") {
    const dir = arg ?? values.project ?? ".";
    const project = await loadProject(dir);
    const result = checkProject(project);
    if (cmd === "check") {
      if (values.json) console.log(JSON.stringify(result, null, 2));
      else printIssues(result, project.root);
      return result.errors.length > 0 ? 1 : 0;
    }
    if (result.errors.length > 0 && !values.force) {
      printIssues(result, project.root);
      console.log(`Not writing output: fix the errors first, or pass --force.`);
      return 1;
    }
    const model = new Model(project);
    const written = cmd === "index" ? await writeIndex(model) : await buildAll(model);
    const out = path.relative(process.cwd(), path.join(project.root, OUT_DIR)) || OUT_DIR;
    const count = (dir: string) => written.filter((f) => f.includes(`${OUT_DIR}${path.sep}${dir}${path.sep}`)).length;
    console.log(`  ${out}/index.json, index.md${cmd === "build" ? `, views/ (${count("views")}), parts/ (${count("parts")})` : ""}`);
    if (cmd === "build") {
      const html = written.find((f) => f.endsWith(`${path.sep}viewer${path.sep}index.html`));
      console.log(html ? `  static viewer: ${path.relative(process.cwd(), html)} (open it in a browser, or host the viewer/ folder)` : "  static viewer skipped: run `pnpm build:viewer` first");
    }
    console.log(`${written.length} file(s) written; ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    return 0;
  }

  if (cmd === "mcp") {
    // stdout 是 MCP 协议通道：这里不能 console.log
    const { runMcp } = await import("./mcp.js");
    await runMcp(arg ?? values.project ?? process.env.AXONO_PROJECT ?? process.env.PARTSCOPE_PROJECT ?? ".");
    return new Promise<number>(() => {});
  }

  if (cmd === "view" || cmd === "serve") return serve(arg ?? values.project ?? ".", Number(values.port ?? 4173), !values["no-open"]);

  if (cmd === "show") {
    if (!arg) {
      console.error("show: missing <id>");
      return 2;
    }
    const project = await loadProject(values.project ?? ".");
    const model = new Model(project);
    const part = project.parts.get(arg);
    if (!part) {
      console.error(`show: no part with id "${arg}"`);
      return 1;
    }
    const lod = values.lod ?? "1";
    if (lod === "2") {
      const r = l2(part, values.section);
      if (!r) {
        console.error(`show: "${arg}" has no section "${values.section}". Sections: ${part.sections.map((s) => s.heading || "(intro)").join(", ")}`);
        return 1;
      }
      console.log(values.json ? JSON.stringify(r, null, 2) : r.text);
      return 0;
    }
    if (lod !== "1") {
      console.error("show: --lod must be 1 or 2");
      return 2;
    }
    const r = l1(model, part);
    if (values.json) {
      console.log(JSON.stringify(r, null, 2));
      return 0;
    }
    const out: string[] = [];
    out.push(`${r.name}${r.name !== r.id ? ` (${r.id})` : ""}  [${[r.kindLabel, r.status].filter(Boolean).join(" · ")}]`);
    if (r.breadcrumb.length) out.push(`  path: ${[...r.breadcrumb.map((b) => b.name), r.name].join(" › ")}`);
    out.push(`  ${r.summary}`);
    const extra = Object.entries(r.fields).filter(([k]) => !["id", "name", "kind", "parent", "summary", "status", "links"].includes(k));
    for (const [k, v] of extra) out.push(`  ${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
    out.push(`  links: ${r.internalLinks} internal, ${r.externalLinks} external (subtree)`);
    if (r.childList.length) {
      out.push(`children (${r.childList.length}):`);
      for (const c of r.childList) out.push(`  - ${c.name} [${c.kindLabel}${c.status ? ` · ${c.status}` : ""}] ${c.summary}`);
    }
    const linkLine = (arrow: string, l: (typeof r.outgoing)[number]) =>
      `  ${arrow} ${arrow === "↺" ? "" : `${l.otherName}  `}${l.display}${l.implicit ? " (implicit, from matrix)" : ""}${l.value ? ` = ${l.value}` : ""}${l.card ? `  [${l.card}]` : ""}${l.status ? `  (${l.status})` : ""}${l.note ? `  — ${l.note}` : ""}`;
    if (r.outgoing.length) {
      out.push(`outgoing (${r.outgoing.length}):`);
      for (const l of r.outgoing) out.push(linkLine("→", l));
    }
    if (r.incoming.length) {
      out.push(`incoming (${r.incoming.length}):`);
      for (const l of r.incoming) out.push(linkLine("←", l));
    }
    if (r.selfLinks.length) {
      out.push(`self relations (${r.selfLinks.length}):`);
      for (const l of r.selfLinks) out.push(linkLine("↺", l));
    }
    if (r.sections.length) {
      out.push(`sections:`);
      for (const s of r.sections) out.push(`  - ${s.heading || "(intro)"}  ${s.chars} chars`);
    }
    out.push(`file: ${r.file}  hash: ${r.hash.slice(0, 12)}`);
    console.log(out.join("\n"));
    return 0;
  }

  console.error(`Unknown command "${cmd}".\n`);
  console.log(USAGE);
  return 2;
}

/** 查看器的构建产物：dist/viewer（从 dist/cli.js 或 src/cli.ts 运行都能找到） */
const viewerDir = viewerDistDir;

/** 用系统默认浏览器打开网址；打不开（没有图形界面等）时只打印提示，不报错 */
function openBrowser(url: string) {
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => console.log(`  (could not open a browser; open ${url} yourself)`));
    child.unref();
  } catch {
    console.log(`  (could not open a browser; open ${url} yourself)`);
  }
}

async function serve(dir: string, port: number, open: boolean): Promise<number> {
  const staticDir = viewerDir();
  if (!staticDir) {
    console.error("serve: the viewer is not built (dist/viewer is missing). In a source checkout, run `pnpm build` first.");
    return 1;
  }
  const data = await createDataServer(dir, { log: (m) => console.log(`  ${m}`) });
  const server = createServer((req, res) => {
    data.middleware(req, res, async () => {
      const url = new URL(req.url ?? "/", "http://x");
      // 单页应用：找不到的路径都回到 index.html
      const file = safeJoin(staticDir, url.pathname === "/" ? "index.html" : url.pathname);
      const target = file && existsSync(file) ? file : path.join(staticDir, "index.html");
      res.writeHead(200, { "content-type": contentType(target), "cache-control": target.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache" });
      res.end(await readFile(target));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  const url = `http://localhost:${port}/`;
  console.log(`Axono viewer: ${url}  (project: ${path.resolve(dir)})`);
  if (open) openBrowser(url);
  console.log("Watching for changes. Press Ctrl+C to stop.");
  await new Promise<void>((resolve) => process.once("SIGINT", resolve));
  data.close();
  server.close();
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  },
);
