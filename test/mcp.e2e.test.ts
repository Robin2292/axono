// 端到端：用 MCP SDK 的客户端通过 stdio 启动 `axono mcp`，走一遍 overview → get_part → create_part → update_part → check
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
let dir = "";
let client: Client;

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text: string }[]; isError?: boolean };
  return { error: !!r.isError, text: r.content[0].text, json: () => JSON.parse(r.content[0].text) };
};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "axono-mcp-"));
  await cp(path.join(ROOT, "examples", "nova-sample"), dir, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
  client = new Client({ name: "axono-test", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", path.join(ROOT, "src", "cli.ts"), "mcp", dir], cwd: ROOT, stderr: "pipe" }),
  );
}, 30_000);
afterAll(async () => {
  await client?.close();
  await rm(dir, { recursive: true, force: true });
});

describe("MCP over stdio", () => {
  it("lists the tools and carries the reading-order instructions", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["check", "create_part", "get_part", "get_view", "impact", "overview", "search", "update_part"]);
    expect(client.getInstructions()).toContain("先 overview");
    expect(tools.find((t) => t.name === "overview")?.annotations?.readOnlyHint).toBe(true);
  });

  it("overview → get_part → create_part → update_part → check", async () => {
    const o = (await call("overview")).json();
    expect(o.top).toHaveLength(3);

    const attr = (await call("get_part", { id: "属性" })).json();
    expect(attr.children).toHaveLength(4);

    const created = (await call("create_part", { id: "冰", kind: "value", parent: "属性", summary: "属性：冰", status: "later" })).json();
    expect(created.ok).toBe(true);
    expect(created.matrix_hints[0]).toContain("栖息偏好");

    const stale = (await call("update_part", { id: "冰", base_hash: "x", fields: { status: "v1" } })).json();
    expect(stale.ok).toBe(false);

    const upd = (
      await call("update_part", {
        id: "冰",
        base_hash: created.base_hash,
        fields: { links: [{ to: "寒冷", type: "prefers", value: "偏好" }, { to: "高温", type: "prefers", value: "排斥" }] },
        section: { heading: "说明", text: "冰属性偏好寒冷区域。" },
      })
    ).json();
    expect(upd.ok).toBe(true);
    expect(upd.part.outgoing).toEqual(["→ 寒冷 偏好=偏好", "→ 高温 偏好=排斥"]);
    expect(upd.matrix_hints[0]).toContain("6 格还空着");

    const v = (await call("get_view", { id: "栖息偏好" })).json();
    expect(v.matrix.table.at(-1)).toBe("冰 | 排斥 | 偏好 |  |  |  |  |  | ");

    expect((await call("check")).json()).toMatchObject({ errors: 0 });
  });

  it("reports tool errors as isError with a helpful message", async () => {
    const r = await call("get_part", { id: "不存在" });
    expect(r.error).toBe(true);
    expect(r.text).toContain("search");
  });
});
