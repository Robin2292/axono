// 风格样张生成器：用核心库读示例项目，把视图（带布局）和每个部件的 L1 / L2 内嵌进单文件 HTML
// 用法：pnpm mockups   →  prototypes/viewer-styles/out/<风格>.html（双击即可打开）
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildView } from "../../src/build.js";
import { l1 } from "../../src/lod.js";
import { Model } from "../../src/model.js";
import type { LayoutSizes } from "../../src/layout.js";
import { ROOT as ROOT_VIEW } from "../../src/model.js";
import { loadProject } from "../../src/parse.js";
import { viewIds } from "../../src/views.js";
import { STYLES, type StyleDef } from "./styles.js";

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, "../..");
const OUT = path.join(HERE, "out");

const PROJECTS = [
  { id: "nova", dir: "examples/nova-sample" },
  { id: "car", dir: "examples/car" },
];


async function projectData(id: string, dir: string, sizes?: StyleDef["sizes"], inlineLabels = false) {
  const project = await loadProject(path.join(ROOT, dir));
  const model = new Model(project);
  const { config } = project;
  const views: Record<string, unknown> = {};
  // 两种布局方向都算好，查看器按屏幕比例挑能放得更大的那个
  // 风格可以给根视图更大的卡片（主次）
  for (const v of viewIds(model)) {
    const sz: Partial<LayoutSizes> | undefined = sizes ? (v === ROOT_VIEW ? sizes.root : sizes.view) : undefined;
    const right = await buildView(model, v, { direction: "RIGHT", sizes: sz, inlineLabels });
    const down = await buildView(model, v, { direction: "DOWN", sizes: sz, inlineLabels });
    views[v] = { ...right, layouts: { RIGHT: right.layout, DOWN: down.layout } };
  }
  const parts: Record<string, unknown> = {};
  for (const p of project.parts.values())
    parts[p.id] = {
      l1: l1(model, p),
      // L2：每一节的正文（查看器展开节标题时显示）
      sections: p.sections.map((s) => ({ heading: s.heading, text: s.text })),
      matrix: (views[p.id] as { matrix?: unknown } | undefined)?.matrix,
    };
  return {
    id,
    name: config.name,
    statuses: config.statuses,
    kinds: config.kinds.map((k) => ({ id: k.id, label: k.label })),
    linkTypes: [...config.link_types, { id: "matrix", label: "矩阵" }],
    views,
    parts,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const cache = new Map<string, string>();
  for (const s of STYLES) {
    // 同样的尺寸只算一次
    const key = JSON.stringify([s.sizes ?? null, !!s.inlineLabels]);
    if (!cache.has(key)) {
      const data = { projects: [] as unknown[] };
      for (const p of PROJECTS) data.projects.push(await projectData(p.id, p.dir, s.sizes, s.inlineLabels));
      // 内嵌在 <script type="application/json"> 里：转义 <，防止提前结束标签
      cache.set(key, JSON.stringify(data).replace(/</g, "\\u003c"));
    }
    const json = cache.get(key)!;
    const [js, base, css] = await Promise.all([
      readFile(path.join(HERE, s.js), "utf8"),
      readFile(path.join(HERE, s.base), "utf8"),
      readFile(path.join(HERE, s.css), "utf8"),
    ]);
    const pages = [{ file: `${s.id}.html`, project: PROJECTS[0].id }, ...(s.extraProjects ?? []).map((p) => ({ file: `${s.id}-${p}.html`, project: p }))];
    for (const page of pages) {
      const html = page.project === PROJECTS[0].id && s.js === "viewer.js" ? legacyHtml(s, base, css, json, js) : modernHtml(s, base, css, json, js, page.project);
      const f = path.join(OUT, page.file);
      await writeFile(f, html);
      console.log(`wrote ${path.relative(ROOT, f)} (${Math.round(html.length / 1024)} KB)`);
    }
  }
}

/** A、C 的页面结构（冻结） */
function legacyHtml(s: StyleDef, base: string, css: string, json: string, js: string): string {
  return `<!doctype html>
<html lang="zh-CN" data-style="${s.id}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Axono 样张 · ${s.name}</title>
<style>
${base}
${css}
</style>
</head>
<body>
<header class="topbar">
  <a class="brand" aria-label="Axono"><svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3z"/><path d="M12 2.5v9.5m0 0 8.5-4.7M12 12l-8.5-4.7M12 12v9.5" class="cut"/></svg><span>Axono</span></a>
  <nav class="crumbs" aria-label="路径"></nav>
  <select id="project" aria-label="示例项目"></select>
</header>
<main class="stage"><div class="canvas-wrap"><div class="canvas"><svg class="edges"></svg><div class="nodes"></div></div></div></main>
<div class="scrim"></div>
<div class="pops"></div>
<script id="data" type="application/json">${json}</script>
<script>
${js}
</script>
</body>
</html>
`;
}

/** B 的页面结构：安全区、可配置强调色、默认打开的示例 */
function modernHtml(s: StyleDef, base: string, css: string, json: string, js: string, project: string): string {
  return `<!doctype html>
<html lang="zh-CN" data-style="${s.id}" data-project="${project}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f6f6f8">
<title>Axono 样张 · ${s.name}</title>
<style>
${base}
${css}
${s.accent ? `:root { --accent: ${s.accent}; }` : ""}
</style>
</head>
<body>
<header class="topbar">
  <a class="brand" aria-label="Axono"><svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3z"/><path d="M12 2.5v9.5m0 0 8.5-4.7M12 12l-8.5-4.7M12 12v9.5" class="cut"/></svg><span>Axono</span></a>
  <nav class="crumbs" aria-label="路径"></nav>
  <select id="project" aria-label="示例项目"></select>
</header>
<main class="stage"><div class="canvas-wrap"><div class="canvas"><svg class="edges"></svg><div class="nodes"></div></div></div></main>
<div class="scrim"></div>
<div class="pops"></div>
<div class="pops-exit"></div>
<script id="data" type="application/json">${json}</script>
<script>
${js}
</script>
</body>
</html>
`;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
