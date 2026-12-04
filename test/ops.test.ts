import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OpError, Workspace, check, createPart, edgeText, expandChecklist, getPart, getView, impact, overview, paginate, replaceSection, search, updatePart } from "../src/ops.js";

const EXAMPLES = path.resolve(import.meta.dirname, "../examples");
let dir = "";
let ws: Workspace;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "axono-ops-"));
  await cp(path.join(EXAMPLES, "nova-sample"), dir, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
  ws = new Workspace(dir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("read tools", () => {
  it("overview: top-level parts one per line, rollups, counts", async () => {
    const o = await overview(ws);
    expect(o.project).toBe("Nova 世界模型（样例）");
    expect(o.top).toHaveLength(3);
    expect(o.top.find((l) => l.startsWith("精灵 "))).toMatch(/^精灵 \[分区\] .*子部件 5/);
    expect(o.rollups.some((r) => r.startsWith("精灵 → 世界"))).toBe(true);
    expect(o.errors).toBe(0);
  });

  it("get_part lod 1 / lod 2 / section, with base_hash", async () => {
    const p = await getPart(ws, "精灵物种");
    expect(p).toMatchObject({ id: "精灵物种", path: "精灵 / 精灵物种" });
    expect(p.base_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(p.outgoing!.some((l) => l.startsWith("→ 属性 决定主属性"))).toBe(true);
    expect(p.self).toHaveLength(2);
    expect(p.sections).toEqual(["字段 247字", "自连接 68字"]);
    const sec = await getPart(ws, "精灵物种", 2, "自连接");
    expect(sec.text).toContain("LikeC4");
    expect(sec.base_hash).toBe(p.base_hash);
    await expect(getPart(ws, "nope")).rejects.toThrow(OpError);
    await expect(getPart(ws, "精灵物种", 2, "nope")).rejects.toThrow(/小节/);
  });

  it("get_view: children, rollup edges, matrix table", async () => {
    const v = await getView(ws, "精灵");
    expect(v.children).toHaveLength(5);
    expect((v.external_edges as string[]).some((e) => e.startsWith("属性 → 世界: 偏好×15"))).toBe(true);
    const m = (await getView(ws, "栖息偏好")).matrix as { table: string[]; blank: string };
    expect(m.blank).toBe("不出现");
    expect(m.table[0]).toBe("草 | 排斥 | 排斥 | 可 | 偏好 | 偏好 |  |  | ");
    expect((await getView(ws)).id).toBe("root");
  });

  it("impact counts the implicit matrix links, respects direction and depth", async () => {
    const r = await impact(ws, { id: "属性", depth: 1 });
    const parts = r.items.map((i) => i.part.split(" ")[0]);
    expect(parts).toEqual(expect.arrayContaining(["栖息偏好", "精灵物种", "探索能力"]));
    expect(r.items.find((i) => i.part.startsWith("栖息偏好"))?.path).toContain("（矩阵）");
    expect(r.matrices).toEqual(["栖息偏好：本部件是矩阵的行集合（格子类型 prefers）"]);
    const out = await impact(ws, { id: "属性", depth: 1, direction: "out" });
    expect(out.items.map((i) => i.part.split(" ")[0])).toEqual(["探索能力"]);
    const deep = await impact(ws, { id: "草", depth: 2 });
    expect(deep.items.some((i) => i.distance === 2)).toBe(true);
    const fam = await impact(ws, { id: "草", depth: 1, direction: "out", include_parent: true });
    expect(fam.items.map((i) => i.part.split(" ")[0])).toContain("属性");
    expect(fam.matrices).toEqual(["栖息偏好：父部件是矩阵的行集合（格子类型 prefers）"]);
    // 栖息偏好的正文提到了 [[草]]，没有直接连接：只有 include_mentions 时才算
    expect((await impact(ws, { id: "草", depth: 1, direction: "in" })).items.map((i) => i.part.split(" ")[0])).not.toContain("栖息偏好");
    const men = await impact(ws, { id: "草", depth: 1, direction: "in", include_mentions: true });
    expect(men.items.find((i) => i.part.startsWith("栖息偏好"))?.path).toBe("草 ←提及— 栖息偏好");
  });

  it("search: text, body snippets and filters", async () => {
    const s = await search(ws, { query: "LikeC4" });
    expect(s.items).toHaveLength(1);
    expect(s.items[0].hit).toContain("LikeC4");
    expect((await search(ws, { kind: "value" })).total).toBe(18);
    expect((await search(ws, { status: "later" })).items.map((i) => i.part.split(" ")[0]).sort()).toEqual(["严寒", "高空断崖"]);
    expect((await search(ws, { tag: "核心" })).items[0].part.startsWith("精灵物种")).toBe(true);
  });

  it("check and pagination", async () => {
    expect(await check(ws)).toMatchObject({ errors: 0, warnings: 0, total: 0 });
    const p = paginate(Array.from({ length: 120 }, (_, i) => i));
    expect(p).toMatchObject({ total: 120, next_cursor: "50" });
    expect(p.items).toHaveLength(50);
    const last = paginate(Array.from({ length: 120 }, (_, i) => i), "100");
    expect(last.items).toHaveLength(20);
    expect(last.next_cursor).toBeUndefined();
  });

  it("sees files changed by hand on the next call", async () => {
    const f = path.join(dir, "parts", "精灵", "精灵个体.md");
    await writeFile(f, (await readFile(f, "utf8")).replace("捕获或遇到时生成的一只精灵", "手改过的摘要"));
    expect((await getPart(ws, "精灵个体")).line).toContain("手改过的摘要");
  });
});

describe("create_part", () => {
  it("creates next to the parent's file, returns L1, base_hash, matrix hints and the expanded checklist", async () => {
    const r = await createPart(ws, { id: "冰", kind: "value", parent: "属性", summary: "属性：冰", status: "later" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.file).toBe(path.join("parts", "精灵", "冰.md"));
    expect(r.part!.line).toMatch(/^冰 \[取值·later\]/);
    expect(r.matrix_hints!).toHaveLength(1);
    expect(r.matrix_hints![0]).toMatch(/栖息偏好.*一行「冰」：8 格还空着（空白表示「不出现」）/);
    expect(r.checklist).toEqual(["[通用] 它为什么存在？", "[通用] 和已有的规则、数字有没有冲突？", "[取值] 它在每张用到它的矩阵里都补上了一行或一列吗？"]);
    expect((await check(ws)).errors).toBe(0);
  });

  it("rejects new errors and removes the file", async () => {
    const r = await createPart(ws, { id: "坏的", kind: "nope", summary: "x" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors!.join()).toContain("kind-undefined");
    expect(await readdir(path.join(dir, "parts"))).not.toContain("坏的.md");
    await expect(createPart(ws, { id: "精灵", kind: "area", summary: "x" })).rejects.toThrow(/已经存在/);
    await expect(createPart(ws, { id: "a b", kind: "area", summary: "x" })).rejects.toThrow(/不合法/);
  });

  it("existing errors do not block an unrelated write", async () => {
    const f = path.join(dir, "parts", "精灵", "精灵个体.md");
    await writeFile(f, (await readFile(f, "utf8")).replace("kind: entity", "kind: broken"));
    expect((await check(ws)).errors).toBeGreaterThan(0);
    const r = await createPart(ws, { id: "雷", kind: "value", parent: "属性", summary: "属性：雷" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.existing_errors).toBeGreaterThan(0);
  });

  it("expands { run, for_each } checklists over children", async () => {
    const { model } = await ws.load();
    const items = expandChecklist(model, model.parts.get("属性")!);
    expect(items).toContain("[取值集合] 它被哪些规则表当作行或列？");
    expect(items.filter((i) => i.startsWith("[草 · 取值]"))).toHaveLength(1);
    expect(items.filter((i) => /^\[(草|水|火|电) · 取值\]/.test(i))).toHaveLength(4);
  });
});

describe("update_part", () => {
  it("refuses a stale base_hash and returns the latest content", async () => {
    const r = await updatePart(ws, { id: "精灵个体", base_hash: "0".repeat(64), fields: { summary: "x" } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect("text" in r && r.text).toContain("id: 精灵个体");
    expect(r.base_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes fields, deletes with null, replaces or appends a section, keeps the rest of the file", async () => {
    const p = await getPart(ws, "精灵物种");
    const r = await updatePart(ws, { id: "精灵物种", base_hash: p.base_hash, fields: { summary: "设计时定好的一类精灵", order: null }, section: { heading: "自连接", text: "改过的说明。" } });
    expect(r.ok).toBe(true);
    const text = await readFile(path.join(dir, "parts", "精灵", "精灵物种.md"), "utf8");
    expect(text).toContain("summary: 设计时定好的一类精灵\n");
    expect(text).not.toContain("order:");
    expect(text).toContain("## 自连接\n\n改过的说明。");
    expect(text).toContain("## 字段");
    expect(text).toContain("tags: [ 核心 ]");
    const p2 = await getPart(ws, "精灵物种");
    expect(r.ok && r.base_hash).toBe(p2.base_hash);
    const r2 = await updatePart(ws, { id: "精灵物种", base_hash: p2.base_hash, section: { heading: "新的一节", text: "内容" } });
    expect(r2.ok).toBe(true);
    expect((await getPart(ws, "精灵物种")).sections).toContain("新的一节 2字");
  });

  it("rejects a change that adds an error and restores the file", async () => {
    const f = path.join(dir, "parts", "精灵", "精灵个体.md");
    const before = await readFile(f, "utf8");
    const p = await getPart(ws, "精灵个体");
    const r = await updatePart(ws, { id: "精灵个体", base_hash: p.base_hash, fields: { links: [{ to: "不存在", type: "relates" }] } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r as { errors: string[] }).errors.join()).toContain("link-target-missing");
    expect(await readFile(f, "utf8")).toBe(before);
    expect((await readdir(path.dirname(f))).filter((x) => x.includes(".tmp-"))).toEqual([]);
  });

  it("does not change ids and needs something to change", async () => {
    const p = await getPart(ws, "精灵个体");
    await expect(updatePart(ws, { id: "精灵个体", base_hash: p.base_hash, fields: { id: "别的" } })).rejects.toThrow(/改 id/);
    await expect(updatePart(ws, { id: "精灵个体", base_hash: p.base_hash })).rejects.toThrow(/没有要改的内容/);
  });
});

describe("replaceSection", () => {
  it("replaces the right section and ignores ## inside code fences", () => {
    const body = "\n开头\n\n## 甲\n旧\n```\n## 乙\n```\n\n## 乙\n乙的内容\n";
    expect(replaceSection(body, "乙", "新")).toBe("\n开头\n\n## 甲\n旧\n```\n## 乙\n```\n\n## 乙\n\n新\n");
    expect(replaceSection("\n## 甲\n旧\n", "丙", "新")).toBe("\n## 甲\n旧\n\n## 丙\n\n新\n");
  });
});

describe("edgeText: one line per pair, both directions written separately", () => {
  it("never puts reverse links under the forward arrow", () => {
    const e = {
      id: "e:B->A",
      source: "B",
      target: "A",
      count: 3,
      back: 1,
      direct: 3,
      rollup: false,
      links: [],
      labels: [
        { text: "拥有", type: "relates", count: 2 },
        { text: "驻守", type: "relates", count: 1, back: true as const },
      ],
    };
    expect(edgeText(e)).toBe("B → A: 拥有×2；A → B: 驻守×1");
    expect(edgeText({ ...e, back: 0, labels: [e.labels[0]] })).toBe("B → A: 拥有×2");
  });
});
