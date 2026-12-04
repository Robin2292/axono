import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { type Server, createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type DataServer, createDataServer, editorCommand, isLocalHost, safeJoin } from "../src/serve.js";

const EXAMPLES = path.resolve(import.meta.dirname, "../examples");
let dir = "";
let data: DataServer;
let server: Server;
let base = "";
const opened: string[] = [];

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "axono-serve-"));
  await cp(path.join(EXAMPLES, "car"), dir, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
  data = await createDataServer(dir, { open: async (f) => void opened.push(f) });
  server = createServer((req, res) => data.middleware(req, res, () => res.writeHead(418).end()));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  data.close();
  server.close();
  await rm(dir, { recursive: true, force: true });
});

describe("open in editor", () => {
  it("opens a known part's file on POST with the header; refuses anything else", async () => {
    const post = (id: string, headers: Record<string, string> = { "x-axono": "1" }) => fetch(`${base}/open?id=${encodeURIComponent(id)}`, { method: "POST", headers });
    expect((await post("车轮")).status).toBe(204);
    expect(opened.at(-1)).toBe(path.join(dir, "parts", "车轮.md"));
    expect((await post("不存在")).status).toBe(404);
    expect((await post("车轮", {})).status).toBe(403);
    expect((await fetch(`${base}/open?id=车轮`)).status).toBe(403);
    // 别的域名指向本机（DNS rebinding）：Host 不是本机名字，拒绝
    const rebound = await new Promise<number>((resolve, reject) => {
      const u = new URL(`${base}/open?id=${encodeURIComponent("车轮")}`);
      const r = request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: "POST", headers: { "x-axono": "1", host: "evil.example" } }, (res) => resolve(res.statusCode ?? 0));
      r.on("error", reject);
      r.end();
    });
    expect(rebound).toBe(403);
    expect(opened).toHaveLength(1);
  });
  it("uses AXONO_EDITOR when set, otherwise the system's default app", () => {
    expect(editorCommand("/p/a.md", { AXONO_EDITOR: "code -r" }, "darwin")).toEqual(["code", ["-r", "/p/a.md"]]);
    expect(editorCommand("/p/a.md", {}, "darwin")).toEqual(["open", ["/p/a.md"]]);
    expect(editorCommand("/p/a.md", {}, "linux")).toEqual(["xdg-open", ["/p/a.md"]]);
    // Windows 不用 cmd /c start：文件名里的 & 不会被当成命令
    expect(editorCommand("C:/a&calc.md", {}, "win32")).toEqual(["explorer.exe", ["C:/a&calc.md"]]);
    // 带空格的编辑器路径用双引号
    expect(editorCommand("/p/a.md", { AXONO_EDITOR: '"/Applications/My Editor.app/bin/ed" -n' }, "darwin")).toEqual(["/Applications/My Editor.app/bin/ed", ["-n", "/p/a.md"]]);
  });
  it("only accepts local host names (DNS rebinding)", () => {
    for (const h of ["localhost:4173", "127.0.0.1:5173", "[::1]:4173", "localhost", "app.localhost:1"]) expect(isLocalHost(h), h).toBe(true);
    for (const h of ["evil.example:4173", "127.0.0.1.evil.example", undefined, ""]) expect(isLocalHost(h), String(h)).toBe(false);
  });
});

describe("data server", () => {
  it("serves index, views and parts from .axono/", async () => {
    const index = await (await fetch(`${base}/data/index.json`)).json();
    expect(index.name).toBe("汽车");
    expect(index.version).toBe(data.status().version);
    const view = await fetch(`${base}/data/views/${encodeURIComponent("汽车")}.json`);
    expect(view.status).toBe(200);
    expect(view.headers.get("content-type")).toContain("application/json");
    const part = await (await fetch(`${base}/data/parts/${encodeURIComponent("车轮")}.json`)).json();
    expect(part.l1.outgoing[0].other).toBe("汽车");
  });

  it("caches versioned requests, not index.json", async () => {
    expect((await fetch(`${base}/data/index.json`)).headers.get("cache-control")).toBe("no-cache");
    expect((await fetch(`${base}/data/views/root.json?v=abc`)).headers.get("cache-control")).toContain("immutable");
  });

  it("404s missing files and refuses paths outside the folder", async () => {
    expect((await fetch(`${base}/data/views/nope.json`)).status).toBe(404);
    expect(safeJoin("/a/b", "../../etc/passwd")).toBe(path.resolve("/a/b/etc/passwd"));
    expect(safeJoin("/a/b", "%2e%2e/%2e%2e/x")).toBe(path.resolve("/a/b/x"));
    expect(safeJoin("/a/b", "%E0%A4%A")).toBeUndefined();
  });

  it("passes other paths on", async () => {
    expect((await fetch(`${base}/index.html`)).status).toBe(418);
  });

  it("rebuilds on change and pushes the new version over SSE; keeps the last good build on errors", async () => {
    const before = data.status().version;
    const file = path.join(dir, "parts", "车身.md");
    await writeFile(file, (await readFile(file, "utf8")).replace("乘员舱和外壳", "乘员舱和车壳"));
    const after = await data.rebuild();
    expect(after.version).not.toBe(before);
    expect(after.errors).toBe(0);

    await writeFile(file, (await readFile(file, "utf8")).replace("kind: assembly", "kind: nope"));
    const broken = await data.rebuild();
    expect(broken.errors).toBeGreaterThan(0);
    expect(broken.version).toBe(after.version);
    expect(broken.messages.join("\n")).toContain("nope");

    const ctrl = new AbortController();
    const res = await fetch(`${base}/events`, { signal: ctrl.signal });
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toMatch(/^data: /);
    expect(JSON.parse(first.slice(6)).errors).toBeGreaterThan(0);
    ctrl.abort();
  });
});

describe("views on demand", () => {
  it("serve writes no views up front, computes one when requested, then caches it", async () => {
    const d2 = await mkdtemp(path.join(tmpdir(), "axono-lazy-"));
    await cp(path.join(EXAMPLES, "nova-sample"), d2, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
    const ds = await createDataServer(d2, { watch: false, warmUp: false });
    const { readdir } = await import("node:fs/promises");
    expect(await readdir(path.join(d2, ".axono", "views"))).toEqual([]);
    const srv = createServer((req, res) => ds.middleware(req, res, () => res.writeHead(404).end()));
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const b = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    const v = await (await fetch(`${b}/data/views/${encodeURIComponent("精灵")}.json`)).json();
    expect(v.id).toBe("精灵");
    expect(Object.keys(v.layouts)).toEqual(["RIGHT", "DOWN"]);
    expect(await readdir(path.join(d2, ".axono", "views"))).toEqual(["精灵.json"]);
    expect((await fetch(`${b}/data/views/nope.json`)).status).toBe(404);
    ds.close();
    srv.close();
    await rm(d2, { recursive: true, force: true });
  });
});

describe("viewer refresh after MCP writes", () => {
  it("an update_part write (atomic rename) triggers a rebuild with a new version", async () => {
    const { Workspace, getPart, updatePart } = await import("../src/ops.js");
    const d3 = await mkdtemp(path.join(tmpdir(), "axono-live-"));
    await cp(path.join(EXAMPLES, "car"), d3, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
    const ds = await createDataServer(d3, { warmUp: false });
    const v0 = ds.status().version;
    const ws = new Workspace(d3);
    const p = await getPart(ws, "车身");
    const r = await updatePart(ws, { id: "车身", base_hash: p.base_hash, fields: { summary: "乘员舱和车壳" } });
    expect(r.ok).toBe(true);
    const t0 = Date.now();
    while (ds.status().version === v0 && Date.now() - t0 < 5000) await new Promise((res) => setTimeout(res, 50));
    expect(ds.status().version).not.toBe(v0);
    ds.close();
    await rm(d3, { recursive: true, force: true });
  });
});
