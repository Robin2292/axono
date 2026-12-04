// 生成物：.axono/index.json、index.md、views/<id>.json（规范 §10）
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { type L0, type L1, type LinkRef, l0, l1, linkRef } from "./lod.js";
import { type LayoutOptions, type ViewLayout, layoutView } from "./layout.js";
import { MATRIX_LINK_TYPE, Model, ROOT } from "./model.js";
import type { Project } from "./types.js";
import { VIEWER_PROFILE, type ViewerProfile } from "./profile.js";
import { writeStaticViewer } from "./static-viewer.js";
import { type MatrixData, type PartView, computeView, matrixData, viewIds } from "./views.js";

export const OUT_DIR = ".axono";
export const GENERATOR = { name: "axono", version: "0.1.0", spec: "0.8" };

export interface IndexPart extends L0 {
  parent?: string;
  order?: number;
  tags: string[];
  file: string;
  hash: string;
  /** 有没有自己的视图（views/<id>.json） */
  hasView: boolean;
  links: LinkRef[];
}

export interface IndexJson {
  generator: typeof GENERATOR;
  spec: string;
  name: string;
  language?: string;
  statuses: Project["config"]["statuses"];
  kinds: { id: string; label: string }[];
  linkTypes: Project["config"]["link_types"];
  /** 顶层部件 id（按 order 排序） */
  top: string[];
  /** 按树的深度优先顺序 */
  parts: IndexPart[];
  /** 每个源文件的 sha256 */
  files: Record<string, string>;
  /** 内容版本：源文件哈希的哈希。查看器用它判断要不要重新加载 */
  version: string;
}

export interface ViewJson extends PartView {
  generator: typeof GENERATOR;
  /** 默认布局（横排） */
  layout: ViewLayout;
  /** 各方向的布局；查看器按屏幕比例挑 */
  layouts?: Partial<Record<"RIGHT" | "DOWN", ViewLayout>>;
}

/** parts/<id>.json：浮窗按需加载的内容（L1 + 各节正文 L2 + 矩阵） */
export interface PartJson {
  generator: typeof GENERATOR;
  id: string;
  l1: L1;
  sections: { heading: string; text: string }[];
  matrix?: MatrixData;
}

/** 按树的深度优先顺序列出部件 */
export function treeOrder(model: Model): { id: string; depth: number }[] {
  const out: { id: string; depth: number }[] = [];
  const walk = (id: string, depth: number) => {
    for (const c of model.childrenOf(id)) {
      out.push({ id: c.id, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(ROOT, 0);
  return out;
}

export function buildIndex(model: Model): IndexJson {
  const { config } = model.project;
  const withView = new Set(viewIds(model));
  const parts: IndexPart[] = treeOrder(model).map(({ id }) => {
    const p = model.parts.get(id)!;
    const r: IndexPart = {
      ...l0(model, p),
      tags: p.tags,
      file: p.file,
      hash: p.hash,
      hasView: withView.has(id),
      // 含 matrix 推出的隐含连接（implicit: true）
      links: model.outgoing(id).map((l) => linkRef(model, l)),
    };
    const parent = model.parentOf(id);
    if (parent !== ROOT) r.parent = parent;
    if (p.order !== undefined) r.order = p.order;
    return r;
  });
  const files: Record<string, string> = { [model.project.configFile]: model.project.configHash };
  for (const p of model.project.allParts) files[p.file] = p.hash;
  const version = createHash("sha256")
    .update(JSON.stringify(Object.entries(files).sort()))
    .digest("hex")
    .slice(0, 16);
  const out: IndexJson = {
    generator: GENERATOR,
    spec: config.spec,
    name: config.name,
    statuses: config.statuses,
    kinds: config.kinds.map((k) => ({ id: k.id, label: k.label })),
    linkTypes: config.link_types,
    top: model.childrenOf(ROOT).map((p) => p.id),
    parts,
    files,
    version,
  };
  if (config.language) out.language = config.language;
  return out;
}

/** index.md：一行一个部件，按树缩进 */
export function indexMarkdown(model: Model): string {
  const { config } = model.project;
  const lines = [`# ${config.name || "Axono 项目"}`, "", `部件 ${model.parts.size} 个，连接 ${model.links.length} 条。`, ""];
  for (const { id, depth } of treeOrder(model)) {
    const x = l0(model, model.parts.get(id)!);
    const meta = [x.kindLabel, x.status].filter(Boolean).join(" · ");
    const name = x.name === x.id ? x.id : `${x.name}（${x.id}）`;
    const counts = [
      x.children > 0 ? `子部件 ${x.children}` : "",
      x.internalLinks + x.externalLinks > 0 ? `连接 内 ${x.internalLinks} / 外 ${x.externalLinks}` : "",
    ]
      .filter(Boolean)
      .join("，");
    lines.push(`${"  ".repeat(depth)}- **${name}** [${meta}] ${x.summary}${counts ? `（${counts}）` : ""}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function buildView(model: Model, id: string, opts?: LayoutOptions): Promise<ViewJson> {
  const view = computeView(model, id);
  const typeLabels: Record<string, string> = { [MATRIX_LINK_TYPE]: model.linkTypeLabel(MATRIX_LINK_TYPE) };
  for (const t of model.project.config.link_types) typeLabels[t.id] = t.label;
  const layout = await layoutView(view, { typeLabels, ...opts });
  return { generator: GENERATOR, ...view, layout };
}

/** 查看器用的视图：按规格算各方向的布局 */
export async function buildViewerView(model: Model, id: string, profile: ViewerProfile = VIEWER_PROFILE): Promise<ViewJson> {
  const sizes = id === ROOT ? profile.root : profile.view;
  const layouts: ViewJson["layouts"] = {};
  let first: ViewJson | undefined;
  for (const direction of profile.directions) {
    const v = await buildView(model, id, { direction, sizes, inlineLabels: profile.inlineLabels, collapseExternal: profile.collapseExternal });
    layouts[direction] = v.layout;
    first ??= v;
  }
  return { ...first!, layouts };
}

export function buildPart(model: Model, id: string): PartJson {
  const p = model.parts.get(id);
  if (!p) throw new Error(`部件「${id}」不存在`);
  const out: PartJson = {
    generator: GENERATOR,
    id,
    l1: l1(model, p),
    sections: p.sections.map((s) => ({ heading: s.heading, text: s.text })),
  };
  const m = matrixData(model, p);
  if (m) out.matrix = m;
  return out;
}

/** 视图文件名：部件 id 本身已经不含路径分隔符等字符（§4.1） */
export function viewFileName(id: string): string {
  return `${id}.json`;
}

export async function writeIndex(model: Model): Promise<string[]> {
  const dir = path.join(model.project.root, OUT_DIR);
  await mkdir(dir, { recursive: true });
  const a = path.join(dir, "index.json");
  const b = path.join(dir, "index.md");
  await writeFile(a, JSON.stringify(buildIndex(model)));
  await writeFile(b, indexMarkdown(model));
  return [a, b];
}

/**
 * 写出全部生成物：index.json / index.md、views/<id>.json（查看器规格的布局）、parts/<id>.json（浮窗内容）。
 * 查看器按需加载：先读 index，进入视图时读 views，打开浮窗时读 parts
 */
export async function buildAll(model: Model, profile: ViewerProfile = VIEWER_PROFILE, opts: { views?: boolean; viewer?: boolean } = {}): Promise<string[]> {
  const written = await writeIndex(model);
  const out = path.join(model.project.root, OUT_DIR);
  const viewsDir = path.join(out, "views");
  const partsDir = path.join(out, "parts");
  // 后台可能正往 views/ 里写（serve 的预热）：删除时重试
  await rm(viewsDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  await rm(partsDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  await mkdir(viewsDir, { recursive: true });
  await mkdir(partsDir, { recursive: true });
  // views: false 时只建空文件夹，视图由 serve 按需计算（布局是构建里最慢的部分）
  if (opts.views !== false)
    for (const id of viewIds(model)) {
      const f = path.join(viewsDir, viewFileName(id));
      await writeFile(f, JSON.stringify(await buildViewerView(model, id, profile)));
      written.push(f);
    }
  for (const id of model.parts.keys()) {
    const f = path.join(partsDir, viewFileName(id));
    await writeFile(f, JSON.stringify(buildPart(model, id)));
    written.push(f);
  }
  // 静态查看器（.axono/viewer/）：查看器构建过才写
  if (opts.viewer !== false && opts.views !== false) written.push(...((await writeStaticViewer(out)) ?? []));
  return written;
}
