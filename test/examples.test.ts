// 端到端：examples/ 下的示例项目
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type IndexJson, type ViewJson, buildAll } from "../src/build.js";
import { checkProject } from "../src/check.js";
import { l1 } from "../src/lod.js";
import { Model } from "../src/model.js";
import { loadProject } from "../src/parse.js";

const EXAMPLES = path.resolve(import.meta.dirname, "../examples");
const tmp: string[] = [];
afterAll(async () => {
  for (const d of tmp) await rm(d, { recursive: true, force: true });
});

/** 把示例复制到临时文件夹再 build，不弄脏仓库 */
async function buildCopy(name: string) {
  const dir = await mkdtemp(path.join(tmpdir(), `axono-${name}-`));
  tmp.push(dir);
  await cp(path.join(EXAMPLES, name), dir, { recursive: true, filter: (src) => !src.includes(".axono") && !src.includes(".partscope") });
  const project = await loadProject(dir);
  await buildAll(new Model(project));
  const out = path.join(dir, ".axono");
  const index = JSON.parse(await readFile(path.join(out, "index.json"), "utf8")) as IndexJson;
  const views: Record<string, ViewJson> = {};
  for (const f of await readdir(path.join(out, "views")))
    views[f.replace(/\.json$/, "")] = JSON.parse(await readFile(path.join(out, "views", f), "utf8"));
  return { project, index, views, out };
}

describe("examples/car", () => {
  it("checks with zero errors and zero warnings", async () => {
    const r = checkProject(await loadProject(path.join(EXAMPLES, "car")));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("builds index and views; 汽车 view has the rollup 动力总成 → 底盘 ×1 (spec §13)", async () => {
    const { index, views, out } = await buildCopy("car");
    expect(index.parts.map((p) => p.id)).toEqual(["汽车", "动力总成", "发动机", "变速箱", "底盘", "传动轴", "车轮", "车身"]);
    expect(Object.keys(index.files)).toContain("axono.yaml");
    expect(Object.keys(views).sort()).toEqual(["root", "动力总成", "底盘", "汽车"].sort());
    const v = views["汽车"];
    expect(v.edges.map((e) => [e.source, e.target, e.count, e.rollup])).toEqual([["动力总成", "底盘", 1, true]]);
    expect(v.edges[0].links[0]).toMatchObject({ from: "变速箱", to: "传动轴" });
    // 汇总连接不在线上写字（点开线看明细）
    expect(v.layout.edges[v.edges[0].id].label).toBeUndefined();
    for (const c of v.children) expect(v.layout.nodes[c.id]).toBeDefined();
    expect(await readFile(path.join(out, "index.md"), "utf8")).toContain("- **汽车** [总成]");
  });
});

describe("build output for the viewer (on-demand loading)", () => {
  it("writes parts/<id>.json for every part and views with both layout directions", async () => {
    const { project, index, views, out } = await buildCopy("nova-sample");
    expect(index.version).toMatch(/^[0-9a-f]{16}$/);
    for (const id of project.parts.keys()) {
      const p = JSON.parse(await readFile(path.join(out, "parts", `${id}.json`), "utf8"));
      expect(p.id).toBe(id);
      expect(p.l1.id).toBe(id);
    }
    const sp = JSON.parse(await readFile(path.join(out, "parts", "精灵物种.json"), "utf8"));
    expect(sp.sections.map((s: { heading: string }) => s.heading)).toEqual(["字段", "自连接"]);
    expect(sp.l1.selfLinks).toHaveLength(2);
    const rule = JSON.parse(await readFile(path.join(out, "parts", "栖息偏好.json"), "utf8"));
    expect(rule.matrix.blank).toBe("不出现");
    for (const v of Object.values(views)) {
      expect(Object.keys(v.layouts ?? {}).sort()).toEqual(["DOWN", "RIGHT"]);
      for (const e of Object.values(v.layouts!.RIGHT!.edges)) expect(e.points.length).toBeGreaterThanOrEqual(2);
    }
    // 根视图用大卡片
    const rootBox = Object.values(views.root.layout.nodes)[0];
    const childBox = Object.values(views["精灵"].layout.nodes)[0];
    expect(rootBox.height).toBeGreaterThan(childBox.height);
  });

  it("version changes when a source file changes", async () => {
    const a = await buildCopy("car");
    const file = path.join(a.project.root, "parts", "车身.md");
    await writeFile(file, (await readFile(file, "utf8")).replace("乘员舱和外壳", "乘员舱和车壳"));
    const model = new Model(await loadProject(a.project.root));
    const { buildIndex } = await import("../src/build.js");
    expect(buildIndex(model).version).not.toBe(a.index.version);
  });
});

describe("examples/nova-sample", () => {
  it("checks with zero errors and zero warnings (matrix declares blank)", async () => {
    const r = checkProject(await loadProject(path.join(EXAMPLES, "nova-sample")));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("keeps the self-links LikeC4 could not express, as self relations in L1 (not drawn)", async () => {
    const project = await loadProject(path.join(EXAMPLES, "nova-sample"));
    const model = new Model(project);
    const r = l1(model, project.parts.get("精灵物种")!);
    expect(r.selfLinks.map((l) => [l.display, l.status])).toEqual([
      ["进化为", "v1"],
      ["捕食", "later"],
    ]);
    const { views } = await buildCopy("nova-sample");
    expect(views["精灵"].edges.filter((e) => e.source === e.target)).toEqual([]);
  });

  it("builds the 栖息偏好 matrix (4 属性 × 8 区域特征)", async () => {
    const { views } = await buildCopy("nova-sample");
    const m = views["栖息偏好"].matrix!;
    expect(m.rows.map((r) => r.id)).toEqual(["草", "水", "火", "电"]);
    expect(m.cols).toHaveLength(8);
    const cell = (r: string, c: string) => m.cells.find((x) => x.row === r && x.col === c)?.value;
    expect(cell("草", "高温")).toBe("排斥");
    expect(cell("火", "高温")).toBe("偏好");
    expect(cell("电", "金属遗迹")).toBe("偏好");
    expect(cell("电", "高温")).toBeUndefined();
    expect(m.blank).toBe("不出现");
  });

  it("root view rolls 属性 × 区域特征 cells up to 精灵 → 世界", async () => {
    const { views } = await buildCopy("nova-sample");
    const e = views.root.edges.find((x) => x.source === "精灵" && x.target === "世界")!;
    expect(e.rollup).toBe(true);
    expect(e.labels.find((l) => l.type === "prefers")?.count).toBe(15);
  });
});

describe("static viewer", () => {
  it("wraps data as scripts the viewer can load from file://", async () => {
    const { dataScript, viewerDistDir, writeStaticViewer } = await import("../src/static-viewer.js");
    expect(dataScript("views/汽车.json", '{"a":1}')).toBe('window.__axonoData("views/汽车.json",{"a":1});\n');
    const { out } = await buildCopy("car");
    if (!viewerDistDir()) return; // 查看器没构建过：build 只写 JSON
    const files = await writeStaticViewer(out);
    expect(files).not.toBeNull();
    const html = await readFile(path.join(out, "viewer", "index.html"), "utf8");
    expect(html).toContain("window.AXONO_STATIC = true");
    const js = await readFile(path.join(out, "viewer", "data", "views", "汽车.js"), "utf8");
    expect(js.startsWith('window.__axonoData("views/汽车.json",')).toBe(true);
  });
});
