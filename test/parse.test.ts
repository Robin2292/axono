import { describe, expect, it } from "vitest";
import { parseMentions, parsePartFile, parseProject, parseSections, splitFrontmatter } from "../src/parse.js";
import { makeProject } from "./helpers.js";

describe("frontmatter", () => {
  it("splits YAML and body", () => {
    expect(splitFrontmatter("---\nid: a\n---\nbody")).toEqual({ yaml: "id: a", body: "body" });
    expect(splitFrontmatter("no frontmatter")).toBeNull();
  });
});

describe("parsePartFile", () => {
  const text = `---
id: 精灵物种
name: 精灵物种（设计）
kind: entity
parent: 精灵
summary: 设计时定好的一类精灵
status: v1
order: 10
tags: [核心]
custom: 保留
links:
  - to: 属性
    type: relates
    label: 决定主属性
    card: "0..n:1"
    status: v1
    weight: 3
  - { to: 精灵物种, type: relates, label: 进化为, card: 1 }
---
开头一段。

## 字段

| 字段 | 说明 |
见 [[属性]] 和 [[区域特征|特征]]、[[精灵个体#字段]]。

\`\`\`
## 代码里的标题不算
[[代码里的提及不算]]
\`\`\`

## 进化
等级 16。
`;
  const { part, issues } = parsePartFile("parts/精灵物种.md", text);

  it("reads all fields", () => {
    expect(issues).toEqual([]);
    expect(part).toMatchObject({
      id: "精灵物种",
      name: "精灵物种（设计）",
      kind: "entity",
      parent: "精灵",
      status: "v1",
      order: 10,
      tags: ["核心"],
    });
    expect(part!.fields.custom).toBe("保留");
    expect(part!.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reads links with extra fields; numeric card becomes a string", () => {
    expect(part!.links).toHaveLength(2);
    expect(part!.links[0]).toMatchObject({ key: "精灵物种#0", from: "精灵物种", to: "属性", label: "决定主属性", card: "0..n:1", extra: { weight: 3 } });
    expect(part!.links[1].card).toBe("1");
  });

  it("splits body sections by ## and ignores code fences", () => {
    expect(part!.sections.map((s) => s.heading)).toEqual(["", "字段", "进化"]);
    expect(part!.sections[2]).toMatchObject({ text: "等级 16。", chars: 5 });
  });

  it("collects [[mentions]] outside code", () => {
    expect(part!.mentions).toEqual(["属性", "区域特征", "精灵个体"]);
  });

  it("reports missing frontmatter and bad YAML", () => {
    expect(parsePartFile("parts/x.md", "hello").issues[0].code).toBe("frontmatter-missing");
    expect(parsePartFile("parts/x.md", "---\nid: [\n---\n").issues[0].code).toBe("frontmatter-yaml");
  });

  it("reports wrong field types", () => {
    const r = parsePartFile("parts/x.md", "---\nid: x\nkind: thing\nsummary: s\norder: 一\ntags: abc\nlinks: nope\n---\n");
    expect(r.issues.map((i) => i.code)).toEqual(["field-type", "field-type", "field-type"]);
  });
});

describe("parseSections / parseMentions", () => {
  it("no headings → one intro section; empty body → none", () => {
    expect(parseSections("只有一段")).toEqual([{ heading: "", text: "只有一段", chars: 4 }]);
    expect(parseSections("\n\n")).toEqual([]);
  });
  it("keeps empty sections that have a heading", () => {
    expect(parseSections("## 空\n## 有\n内容").map((s) => [s.heading, s.chars])).toEqual([
      ["空", 0],
      ["有", 2],
    ]);
  });
  it("ignores inline code mentions", () => {
    expect(parseMentions("`[[a]]` [[b]]")).toEqual(["b"]);
  });
});

describe("parseProject", () => {
  it("indexes parts by id and keeps duplicates in allParts", () => {
    const p = makeProject([{ id: "a" }, { id: "b" }], undefined, { "parts/sub/a2.md": "---\nid: a\nkind: thing\nsummary: dup\n---\n" });
    expect([...p.parts.keys()].sort()).toEqual(["a", "b"]);
    expect(p.allParts).toHaveLength(3);
  });
  it("reports a missing config and a missing parts/ folder", () => {
    expect(parseProject("/x", {}).parseIssues.map((i) => i.code)).toEqual(["config-missing"]);
    expect(makeProject([]).parseIssues.map((i) => i.code)).toEqual(["parts-missing"]);
  });
});

describe("legacy config name (partscope.yaml)", () => {
  const part = partFileFor("a");
  function partFileFor(id: string) {
    return `---\nid: ${id}\nkind: thing\nsummary: ${id}\n---\n`;
  }
  const config = "spec: \"0.6\"\nname: t\nkinds:\n  - { id: thing, label: 东西 }\nlink_types:\n  - { id: uses, label: 使用 }\n";

  it("reads axono.yaml without warnings about the name", () => {
    const p = parseProject("/v", { "axono.yaml": config, "parts/a.md": part });
    expect(p.configFile).toBe("axono.yaml");
    expect(p.config.name).toBe("t");
    expect(p.parseIssues.map((i) => i.code)).not.toContain("config-legacy-name");
  });

  it("falls back to partscope.yaml and warns to rename it", () => {
    const p = parseProject("/v", { "partscope.yaml": config, "parts/a.md": part });
    expect(p.configFile).toBe("partscope.yaml");
    expect(p.config.name).toBe("t");
    const w = p.parseIssues.filter((i) => i.code === "config-legacy-name");
    expect(w).toHaveLength(1);
    expect(w[0].severity).toBe("warning");
    expect(w[0].message).toContain("axono.yaml");
  });

  it("prefers axono.yaml when both exist and warns about the old file", () => {
    const p = parseProject("/v", { "axono.yaml": config, "partscope.yaml": "name: old\n", "parts/a.md": part });
    expect(p.configFile).toBe("axono.yaml");
    expect(p.config.name).toBe("t");
    expect(p.parseIssues.find((i) => i.code === "config-legacy-name")?.severity).toBe("warning");
  });

  it("reports axono.yaml as missing when neither exists", () => {
    const p = parseProject("/v", { "parts/a.md": part });
    expect(p.parseIssues.find((i) => i.code === "config-missing")?.message).toContain("axono.yaml");
  });
});
