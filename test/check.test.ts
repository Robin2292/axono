import { describe, expect, it } from "vitest";
import { textWidth, validCard } from "../src/check.js";
import { BASE_CONFIG, codes, type PartSpec } from "./helpers.js";

/** 一个合法的小项目：分区 + 实体 */
const ok: PartSpec[] = [
  { id: "精灵", kind: "area" },
  { id: "物种", kind: "entity", parent: "精灵", status: "v1", body: "## 字段\n名称", links: [{ to: "精灵", type: "relates" }] },
];

describe("check: valid project", () => {
  it("has no errors or warnings", () => {
    expect(codes(ok)).toMatchObject({ errors: [], warnings: [] });
  });
});

describe("check: errors (spec §8)", () => {
  const e = (parts: PartSpec[], config?: string, extra?: Record<string, string>) => codes(parts, config, extra).errors;

  it("duplicate id", () => {
    expect(e([{ id: "a" }], undefined, { "parts/x/a.md": "---\nid: a\nkind: thing\nsummary: s\n---\n" })).toEqual([
      "id-duplicate",
      "id-duplicate",
    ]);
  });
  it("invalid id", () => {
    expect(e([], undefined, { "parts/x.md": "---\nid: a b\nkind: thing\nsummary: s\n---\n" })).toContain("id-invalid");
    expect(e([], undefined, { "parts/x.md": "---\nid: a/b\nkind: thing\nsummary: s\n---\n" })).toContain("id-invalid");
    expect(e([], undefined, { "parts/x.md": "---\nid: .a\nkind: thing\nsummary: s\n---\n" })).toContain("id-invalid");
    expect(e([], undefined, { "parts/root.md": "---\nid: root\nkind: thing\nsummary: s\n---\n" })).toContain("id-invalid");
    expect(e([{ id: "中文_id-1" }])).toEqual([]);
  });
  it("missing required fields: id, kind, summary, kind.required_fields", () => {
    expect(e([], undefined, { "parts/x.md": "---\nkind: thing\nsummary: s\n---\n" })).toContain("field-missing");
    expect(e([{ id: "a", kind: undefined }])).toEqual(["field-missing"]);
    expect(e([{ id: "a", summary: "" }])).toEqual(["field-missing"]);
    expect(e([{ id: "精灵", kind: "area" }, { id: "物种", kind: "entity", parent: "精灵", body: "## 字段" }])).toEqual(["field-missing"]);
  });
  it("undefined kind, link type, status (part and link)", () => {
    expect(e([{ id: "a", kind: "nope" }])).toEqual(["kind-undefined"]);
    expect(e([{ id: "a", status: "nope" }])).toEqual(["status-undefined"]);
    expect(e([{ id: "a", links: [{ to: "a", type: "nope" }] }])).toEqual(["link-type-undefined"]);
    expect(e([{ id: "a", links: [{ to: "a", type: "relates", status: "nope" }] }])).toEqual(["status-undefined"]);
  });
  it("parent: missing, cycle, allowed_parents", () => {
    expect(e([{ id: "a", parent: "nope" }])).toEqual(["parent-missing"]);
    expect(e([{ id: "a", parent: "b" }, { id: "b", parent: "a" }])).toEqual(["parent-cycle", "parent-cycle"]);
    expect(e([{ id: "a", parent: "a" }])).toEqual(["parent-cycle"]);
    // 进入环但自己不在环上的部件不重复报
    expect(e([{ id: "a", parent: "b" }, { id: "b", parent: "a" }, { id: "c", parent: "a" }])).toEqual(["parent-cycle", "parent-cycle"]);
    // entity 只能放在 area 下面
    expect(e([{ id: "物种", kind: "entity", status: "v1", body: "## 字段" }])).toEqual(["parent-not-allowed"]);
    expect(e([{ id: "x" }, { id: "物种", kind: "entity", parent: "x", status: "v1", body: "## 字段" }])).toEqual(["parent-not-allowed"]);
    // area 只能是顶层
    expect(e([{ id: "x" }, { id: "区", kind: "area", parent: "x" }])).toEqual(["parent-not-allowed"]);
  });
  it("link to a missing part", () => {
    expect(e([{ id: "a", links: [{ to: "nope", type: "relates" }] }])).toEqual(["link-target-missing"]);
    expect(e([{ id: "a", links: [{ type: "relates" }] }])).toEqual(["field-missing"]);
  });
  it("duplicate link = same to + type + label", () => {
    const l = { to: "b", type: "relates", label: "x" };
    expect(e([{ id: "a", links: [l, l] }, { id: "b" }])).toEqual(["link-duplicate"]);
    expect(e([{ id: "a", links: [l, { ...l, label: "y" }, { to: "b", type: "relates" }] }, { id: "b" }])).toEqual([]);
    expect(e([{ id: "a", links: [{ to: "b", type: "relates" }, { to: "b", type: "relates" }] }, { id: "b" }])).toEqual(["link-duplicate"]);
  });
  it("card format", () => {
    expect(e([{ id: "a", links: [{ to: "a", type: "relates", card: "1..n" }] }])).toEqual(["card-invalid"]);
    expect(e([{ id: "a", links: [{ to: "a", type: "relates", card: "0..n:1" }] }])).toEqual([]);
  });
  it("value not in the link type's values; value on a type without values", () => {
    expect(e([{ id: "a", links: [{ to: "a", type: "prefers", value: "讨厌" }] }])).toEqual(["value-invalid"]);
    expect(e([{ id: "a", links: [{ to: "a", type: "relates", value: "偏好" }] }])).toEqual(["value-invalid"]);
    expect(e([{ id: "a", links: [{ to: "a", type: "prefers", value: "排斥" }] }])).toEqual([]);
  });
  it("matrix references a missing enum or link type", () => {
    expect(e([{ id: "r", kind: "rule", matrix: { rows: "nope", cols: "nope2", link_type: "nope3" } }])).toEqual([
      "matrix-invalid",
      "matrix-invalid",
      "matrix-invalid",
    ]);
    expect(e([{ id: "r", kind: "rule", matrix: { rows: "r" } }])).toEqual(["matrix-invalid", "matrix-invalid"]);
  });
  it("config: missing kinds / link_types, bad and reserved ids", () => {
    expect(e([{ id: "a" }], 'spec: "0.2"\nname: x\n')).toEqual(expect.arrayContaining(["config-required", "kind-undefined"]));
    const bad = BASE_CONFIG.replace("{ id: thing, label: 东西 }", "{ id: Thing, label: 东西 }\n  - { id: root, label: 根 }");
    expect(e([{ id: "a", kind: "Thing" }], bad)).toEqual(["config-id-invalid", "config-id-invalid"]);
  });
});

describe("check: warnings (spec §8)", () => {
  const w = (parts: PartSpec[], extra?: Record<string, string>) => codes(parts, undefined, extra).warnings;

  it("summary too long: 60 CJK chars or 120 other chars", () => {
    expect(w([{ id: "a", summary: "字".repeat(60) }])).toEqual(["orphan"]);
    expect(w([{ id: "a", summary: "字".repeat(61) }])).toEqual(["orphan", "summary-too-long"]);
    expect(w([{ id: "a", summary: "x".repeat(121) }])).toEqual(["orphan", "summary-too-long"]);
  });
  it("missing required section", () => {
    expect(w([{ id: "精灵", kind: "area" }, { id: "物种", kind: "entity", parent: "精灵", status: "v1" }])).toEqual(["section-missing"]);
  });
  it("orphan: no parent, no children, no links in or out (self-links do not count)", () => {
    expect(w([{ id: "a" }])).toEqual(["orphan"]);
    expect(w([{ id: "a", links: [{ to: "a", type: "relates" }] }])).toEqual(["orphan"]);
    expect(w([{ id: "a", links: [{ to: "b", type: "relates" }] }, { id: "b" }])).toEqual([]);
    expect(w([{ id: "a" }, { id: "b", parent: "a" }])).toEqual([]);
  });
  it("[[mention]] of a missing part", () => {
    expect(w([{ id: "a", parent: "b", body: "见 [[b]] 和 [[c]]" }, { id: "b" }])).toEqual(["mention-missing"]);
  });
  it("file name differs from id", () => {
    expect(w([{ id: "b" }], { "parts/x.md": "---\nid: a\nkind: thing\nsummary: s\nparent: b\n---\n" })).toEqual(["filename-mismatch"]);
  });
  it("matrix has empty cells", () => {
    const parts: PartSpec[] = [
      { id: "属性", kind: "enum" },
      { id: "草", kind: "value", parent: "属性", links: [{ to: "高温", type: "prefers", value: "排斥" }] },
      { id: "火", kind: "value", parent: "属性", links: [{ to: "高温", type: "prefers", value: "偏好" }] },
      { id: "特征", kind: "enum" },
      { id: "高温", kind: "value", parent: "特征" },
      {
        id: "偏好",
        kind: "rule",
        matrix: { rows: "属性", cols: "特征", link_type: "prefers" },
      },
    ];
    expect(w(parts)).toEqual([]);
    parts.push({ id: "水域", kind: "value", parent: "特征" });
    const r = codes(parts).raw.warnings;
    expect(r.map((i) => i.code)).toEqual(["matrix-empty-cell"]);
    expect(r[0].message).toContain("2 个空格");
    // 写了 blank 就表示空白是有意的，不报警告
    (parts[5].matrix as Record<string, string>).blank = "不出现";
    expect(w(parts)).toEqual([]);
  });

  it("a rule part with a matrix is not an orphan (implicit links count)", () => {
    expect(w([{ id: "E", kind: "enum" }, { id: "r", kind: "rule", matrix: { rows: "E", cols: "E", link_type: "relates", blank: "无" } }])).toEqual([]);
  });
});

describe("helpers", () => {
  it("validCard", () => {
    for (const c of ["1:1", "0..n:1", "1:1..n", "0..1:0..6", "0..n:0..n", " 1 : 1 "]) expect(validCard(c), c).toBe(true);
    for (const c of ["1", "a:b", "0:1", "2..1:1", "n:1", "1..0:1", "1:1:1", "-1:1"]) expect(validCard(c), c).toBe(false);
  });
  it("textWidth counts CJK as 2", () => {
    expect(textWidth("ab字")).toBe(4);
  });
});
