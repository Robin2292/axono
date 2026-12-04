import { describe, expect, it } from "vitest";
import { l0, l1, l2 } from "../src/lod.js";
import { ROOT } from "../src/model.js";
import { computeView, matrixData, viewIds } from "../src/views.js";
import { edgeLabelText, implicitLabelText } from "../src/layout.js";
import { makeModel, type PartSpec } from "./helpers.js";

const d = (to: string, label?: string) => (label ? { to, type: "relates", label } : { to, type: "relates" });

/**
 * 汽车（规范 §13），外加一些边界情况：
 *   汽车
 *   ├─ 动力总成
 *   │   ├─ 发动机 → 变速箱
 *   │   └─ 变速箱 → 传动轴
 *   ├─ 底盘
 *   │   ├─ 传动轴 → 车轮
 *   │   └─ 车轮
 *   │       └─ 轮胎 → 底盘（连向祖先）
 *   └─ 车身
 *   道路（顶层）← 轮胎
 */
const car: PartSpec[] = [
  { id: "汽车" },
  { id: "动力总成", parent: "汽车", order: 1 },
  { id: "发动机", parent: "动力总成", order: 1, links: [d("变速箱", "驱动")] },
  { id: "变速箱", parent: "动力总成", order: 2, links: [d("传动轴", "驱动")] },
  { id: "底盘", parent: "汽车", order: 2 },
  { id: "传动轴", parent: "底盘", order: 1, links: [d("车轮", "驱动")] },
  { id: "车轮", parent: "底盘", order: 2 },
  { id: "轮胎", parent: "车轮", links: [d("底盘", "固定在"), d("道路", "接触")] },
  { id: "车身", parent: "汽车", order: 3 },
  { id: "道路" },
];
const m = makeModel(car);
const pairs = (edges: { source: string; target: string; count: number; rollup: boolean }[]) =>
  edges.map((e) => `${e.source}->${e.target}:${e.count}${e.rollup ? "r" : ""}`);

describe("rollup (§7.2)", () => {
  it("汽车 view: 动力总成 → 底盘 is a rollup of 变速箱 → 传动轴", () => {
    const v = computeView(m, "汽车");
    expect(v.children.map((c) => c.id)).toEqual(["动力总成", "底盘", "车身"]);
    expect(pairs(v.edges)).toEqual(["动力总成->底盘:1r"]);
    expect(v.edges[0].links.map((l) => l.key)).toEqual(["变速箱#0"]);
    expect(v.edges[0].labels).toEqual([{ text: "驱动", type: "relates", count: 1 }]);
    expect(v.internal).toEqual([]);
  });

  it("counts several underlying links, grouped by label", () => {
    const mm = makeModel([
      { id: "P" },
      { id: "A", parent: "P", links: [d("B", "x")] },
      { id: "a1", parent: "A", links: [d("B", "x"), d("b1", "y")] },
      { id: "B", parent: "P" },
      { id: "b1", parent: "B" },
    ]);
    const v = computeView(mm, "P");
    expect(pairs(v.edges)).toEqual(["A->B:3r"]);
    expect(v.edges[0].direct).toBe(1);
    expect(v.edges[0].labels).toEqual([
      { text: "x", type: "relates", count: 2 },
      { text: "y", type: "relates", count: 1 },
    ]);
    expect(v.internal.map((l) => l.key)).toEqual(["A#0"]);
  });

  it("merges both directions into one edge per pair, counting the reverse ones in back", () => {
    const mm = makeModel([
      { id: "P" },
      { id: "A", parent: "P", links: [d("B")] },
      { id: "B", parent: "P", links: [d("A"), d("A", "又")] },
    ]);
    const es = computeView(mm, "P").edges;
    expect(pairs(es)).toEqual(["B->A:3"]);
    expect([es[0].back, es[0].direct]).toEqual([1, 3]);
  });

  it("root view rolls up across top-level parts", () => {
    const v = computeView(m, ROOT);
    expect(v.children.map((c) => c.id)).toEqual(["汽车", "道路"]);
    expect(pairs(v.edges)).toEqual(["汽车->道路:1r"]);
    expect(v.externals).toEqual([]);
    expect(v.hiddenInChildren).toBe(4);
  });
});

describe("links inside one child are only shown in that child's view", () => {
  it("底盘 view shows 传动轴 → 车轮; 汽车 view hides it", () => {
    expect(pairs(computeView(m, "底盘").edges)).toEqual(["传动轴->车轮:1"]);
    // 汽车视图：发动机→变速箱（都在动力总成里）、传动轴→车轮、轮胎→底盘（都在底盘里）被隐藏
    expect(computeView(m, "汽车").hiddenInChildren).toBe(3);
  });
});

describe("external (§7.3)", () => {
  it("summarises the outside end to its ancestor at P's level", () => {
    const v = computeView(m, "动力总成");
    expect(v.externals.map((x) => [x.id, x.ancestor])).toEqual([["底盘", false]]);
    expect(pairs(v.externalEdges)).toEqual(["变速箱->底盘:1r"]);
  });

  it("summarises to a higher-level ancestor's sibling (道路 is top-level)", () => {
    const v = computeView(m, "车轮");
    expect(v.externals.map((x) => [x.id, x.ancestor])).toEqual([
      ["传动轴", false],
      ["底盘", true],
      ["道路", false],
    ]);
    expect(pairs(v.externalEdges).sort()).toEqual(["传动轴->车轮:1", "轮胎->底盘:1", "轮胎->道路:1"]);
  });

  it("an ancestor of P appears as itself, marked ancestor", () => {
    const v = computeView(m, "底盘");
    // 轮胎 → 底盘 is a §7.4 focus link here, not external
    expect(v.externals.map((x) => x.id)).toEqual(["动力总成", "道路"]);
    expect(v.focusLinks).toEqual([{ child: "车轮", direction: "to-focus", link: expect.objectContaining({ key: "轮胎#0" }) }]);
  });

  it("links from P itself to the outside use P as the inner end", () => {
    const mm = makeModel([{ id: "P", links: [d("Q")] }, { id: "c", parent: "P" }, { id: "Q" }]);
    expect(pairs(computeView(mm, "P").externalEdges)).toEqual(["P->Q:1"]);
  });
});

describe("ancestor ↔ descendant and self-links (§7.3–§7.5)", () => {
  const mm = makeModel([
    { id: "星球", links: [d("区域", "包含"), d("星球", "相邻")] },
    { id: "区域", parent: "星球", links: [d("星球", "属于"), d("区域", "连通")] },
    { id: "地点", parent: "区域", links: [d("星球", "坐标系")] },
  ]);

  it("P ↔ descendant becomes a focus marker on the child", () => {
    const v = computeView(mm, "星球");
    expect(v.focusLinks.map((f) => [f.child, f.direction, f.link.key]).sort()).toEqual([
      ["区域", "from-focus", "星球#0"],
      ["区域", "to-focus", "区域#0"],
      ["区域", "to-focus", "地点#0"],
    ]);
  });

  it("self-links are never drawn: no loop, no edge, not counted as hidden", () => {
    for (const id of ["星球", "区域", ROOT]) {
      const v = computeView(mm, id);
      expect(v.edges.filter((e) => e.source === e.target), id).toEqual([]);
      expect(v.internal.filter((l) => l.from === l.to), id).toEqual([]);
      expect(v.externalEdges.filter((e) => e.source === e.target), id).toEqual([]);
    }
    expect(computeView(mm, ROOT).hiddenInChildren).toBe(3);
  });

  it("self-links are listed as self relations in L1 (and not as outgoing / incoming)", () => {
    const r = l1(mm, mm.parts.get("区域")!);
    expect(r.selfLinks.map((l) => [l.key, l.display])).toEqual([["区域#1", "连通"]]);
    expect(r.outgoing.map((l) => l.key)).toEqual(["区域#0"]);
    expect(r.incoming.map((l) => l.key)).toEqual(["星球#0"]);
  });

  it("self-links still count in L0 link numbers", () => {
    expect(l0(mm, mm.parts.get("区域")!)).toMatchObject({ internalLinks: 1, externalLinks: 3 });
  });

  it("in a deeper view, a link to the ancestor shows the ancestor as an external box", () => {
    const v = computeView(mm, "区域");
    expect(v.externals.map((x) => [x.id, x.ancestor])).toEqual([["星球", true]]);
    // 区域 自己 ↔ 星球 的连接，内侧一端就是 区域（外框）
    expect(pairs(v.externalEdges).sort()).toEqual(["区域->星球:2", "地点->星球:1"]);
    // 每条连接记下方向：和线的主方向相反的标 back（查看器和 MCP 按它分组，不再自己推）
    const e = v.externalEdges.find((x) => x.id === "x:区域->星球")!;
    expect(e.links.map((l) => [l.from, l.to, l.back ?? false])).toEqual([
      ["区域", "星球", false],
      ["星球", "区域", true],
    ]);
    expect(e.labels.map((l) => [l.text, l.back ?? false])).toEqual([
      ["属于", false],
      ["包含", true],
    ]);
    const one = v.externalEdges.find((x) => x.id === "x:地点->星球")!;
    expect(one.links.every((l) => !l.back)).toBe(true);
  });
});

describe("L0 / L1 / L2 (§6)", () => {
  it("L0 counts internal and external links of the subtree", () => {
    expect(l0(m, m.parts.get("底盘")!)).toMatchObject({ children: 2, internalLinks: 2, externalLinks: 2 });
    expect(l0(m, m.parts.get("汽车")!)).toMatchObject({ children: 3, internalLinks: 4, externalLinks: 1 });
    expect(l0(m, m.parts.get("车身")!)).toMatchObject({ children: 0, internalLinks: 0, externalLinks: 0 });
  });

  it("a self-link counts as internal", () => {
    const mm = makeModel([{ id: "a", links: [d("a")] }]);
    expect(l0(mm, mm.parts.get("a")!)).toMatchObject({ internalLinks: 1, externalLinks: 0 });
  });

  it("L1 lists fields, children, both link directions with inverse text, and sections", () => {
    const mm = makeModel([
      { id: "a", status: "v1", extra: 1, links: [{ to: "b", type: "relates", label: "决定", card: "0..n:1" }], body: "## 字段\n一二三" },
      { id: "b", links: [{ to: "a", type: "relates" }] },
      { id: "c", parent: "a" },
    ]);
    const r = l1(mm, mm.parts.get("a")!);
    expect(r.fields.extra).toBe(1);
    expect(r.childList.map((c) => c.id)).toEqual(["c"]);
    expect(r.outgoing.map((l) => [l.other, l.display, l.card])).toEqual([["b", "决定", "0..n:1"]]);
    expect(r.incoming.map((l) => [l.other, l.display])).toEqual([["b", "被关联"]]);
    expect(l1(mm, mm.parts.get("b")!).incoming.map((l) => l.display)).toEqual(["被关联：决定"]);
    expect(r.sections).toEqual([{ heading: "字段", chars: 3 }]);
    expect(l1(mm, mm.parts.get("c")!).breadcrumb).toEqual([{ id: "a", name: "a" }]);
  });

  it("L2 returns the whole body or one section", () => {
    const mm = makeModel([{ id: "a", body: "开头\n\n## 字段\n内容\n\n## 其他\nx" }]);
    const p = mm.parts.get("a")!;
    expect(l2(p)!.text).toContain("## 其他");
    expect(l2(p, "字段")!.text).toBe("内容");
    expect(l2(p, "不存在")).toBeUndefined();
  });
});

describe("matrix (§7.5)", () => {
  const mm = makeModel([
    { id: "属性", kind: "enum" },
    { id: "草", kind: "value", parent: "属性", order: 1, links: [{ to: "高温", type: "prefers", value: "排斥" }, { to: "森林", type: "prefers", value: "偏好" }] },
    { id: "火", kind: "value", parent: "属性", order: 2, links: [{ to: "高温", type: "prefers", value: "偏好" }, { to: "高温", type: "relates" }] },
    { id: "特征", kind: "enum" },
    { id: "高温", kind: "value", parent: "特征", order: 1 },
    { id: "森林", kind: "value", parent: "特征", order: 2 },
    { id: "偏好表", kind: "rule", matrix: { rows: "属性", cols: "特征", link_type: "prefers" } },
  ]);

  it("builds rows × cols cells from row → col links of the matrix link type", () => {
    const md = matrixData(mm, mm.parts.get("偏好表")!)!;
    expect(md.rows.map((r) => r.id)).toEqual(["草", "火"]);
    expect(md.cols.map((c) => c.id)).toEqual(["高温", "森林"]);
    expect(md.values).toEqual(["偏好", "可", "排斥"]);
    expect(md.cells.map((c) => `${c.row}×${c.col}=${c.value ?? ""}`)).toEqual(["草×高温=排斥", "草×森林=偏好", "火×高温=偏好", "火×森林="]);
    expect(md.cells[2].links).toHaveLength(1); // relates 连接不算进矩阵
  });

  it("matrix implies links rule → rows / cols (no hand-written dimension links)", () => {
    const keys = mm.links.filter((l) => l.implicit).map((l) => [l.key, l.from, l.to, l.type]);
    expect(keys).toEqual([
      ["偏好表#matrix:rows", "偏好表", "属性", "matrix"],
      ["偏好表#matrix:cols", "偏好表", "特征", "matrix"],
    ]);
    const r = l1(mm, mm.parts.get("属性")!);
    expect(r.incoming.map((l) => [l.other, l.display, l.implicit])).toEqual([["偏好表", "用本部件做行的表", true]]);
    // 直白的说法，不用"矩阵行 / 列"
    expect(mm.links.filter((l) => l.implicit).map((l) => mm.linkText(l))).toEqual(["行：属性", "列：特征"]);
    expect(l0(mm, mm.parts.get("偏好表")!).externalLinks).toBe(2);
    // 根视图里汇总成 偏好表 → 属性、偏好表 → 特征
    expect(pairs(computeView(mm, ROOT).edges).sort()).toEqual(["偏好表->属性:1", "偏好表->特征:1", "属性->特征:4r"]);
  });

  it("implicit links share the pair's edge; an edge is implicit only when all its links are", () => {
    const m2 = makeModel([
      { id: "A", kind: "area" },
      { id: "属性", kind: "enum", parent: "A" },
      { id: "草", kind: "value", parent: "属性" },
      { id: "B", kind: "area" },
      { id: "克制", kind: "rule", parent: "B", links: [{ to: "属性", type: "relates" }], matrix: { rows: "属性", cols: "属性", link_type: "prefers" } },
    ]);
    // 行和列是同一个集合：只推出一条"行和列"
    expect(m2.links.filter((l) => l.implicit).map((l) => [l.key, m2.linkText(l), m2.inverseText(l)])).toEqual([["克制#matrix:both", "行和列：属性", "用本部件做行和列的表"]]);
    const es = computeView(m2, ROOT).edges.filter((e) => e.source === "B");
    expect(es.map((e) => [e.id, e.implicit ?? false, e.count, edgeLabelText(e)])).toEqual([["e:B->A", false, 2, ""]]);
    // 汇总了多张表时按行 / 列合并，不退回成类型名
    expect(implicitLabelText(["行：属性", "行：属性", "列：区域特征", "列：天气", "列：时间段"])).toBe("行：属性 · 列：区域特征、天气、时间段");
    expect(implicitLabelText(["列：a", "列：b", "列：c", "列：d"])).toBe("列：a、b 等 4 个");
  });

  it("the rule part gets its own view with matrix data", () => {
    expect(viewIds(mm)).toContain("偏好表");
    expect(computeView(mm, "偏好表").matrix?.cells).toHaveLength(4);
  });
});
