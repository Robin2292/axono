// 给 AI 用的读写操作（MCP 工具的实现，规范 §11、§12）。返回尽量精简：部件一行化，列表超过 50 项分页
import { readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "yaml";
import { checkProject } from "./check.js";
import { type L0, type L1, l0, l1, l2 } from "./lod.js";
import { Model, ROOT } from "./model.js";
import { CONFIG_FILES, PARTS_DIR, loadProject, sha256, splitFrontmatter } from "./parse.js";
import type { ChecklistItem, Issue, Part, Project } from "./types.js";
import { type ViewEdge, computeView, matrixData } from "./views.js";

export const PAGE_SIZE = 50;

export interface Page<T> {
  total: number;
  items: T[];
  next_cursor?: string;
}

export function paginate<T>(all: T[], cursor?: string, size = PAGE_SIZE): Page<T> {
  const start = Math.max(0, Number.parseInt(cursor ?? "0", 10) || 0);
  const items = all.slice(start, start + size);
  const out: Page<T> = { total: all.length, items };
  if (start + size < all.length) out.next_cursor = String(start + size);
  return out;
}

/** 一行化的 L0：`精灵物种 [实体·v1] 摘要 (子部件 2 · 连接 内2/外4)` */
export function l0Line(x: L0): string {
  const meta = [x.kindLabel, x.status].filter(Boolean).join("·");
  const counts = [x.children ? `子部件 ${x.children}` : "", x.internalLinks + x.externalLinks ? `连接 内${x.internalLinks}/外${x.externalLinks}` : ""].filter(Boolean).join(" · ");
  return `${x.name === x.id ? x.id : `${x.name}（${x.id}）`} [${meta}] ${x.summary}${counts ? ` (${counts})` : ""}`;
}

const issueLine = (i: Issue) => `${i.severity === "error" ? "错误" : "警告"} ${i.code}${i.file ? ` ${i.file}` : ""}: ${i.message}`;
const issueKey = (i: Issue) => `${i.severity}|${i.code}|${i.file ?? ""}|${i.part ?? ""}|${i.message}`;

export class OpError extends Error {}

// ---------- 工作区：按修改时间缓存项目（人直接改了文件，下一次调用就能看到） ----------
export class Workspace {
  readonly root: string;
  private sig = "";
  private cached: { project: Project; model: Model } | null = null;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  private async signature(): Promise<string> {
    const parts: string[] = [];
    const add = async (f: string) => {
      const s = await stat(f).catch(() => null);
      if (s) parts.push(`${path.relative(this.root, f)}:${s.mtimeMs}:${s.size}`);
    };
    for (const f of CONFIG_FILES) await add(path.join(this.root, f));
    const dir = path.join(this.root, PARTS_DIR);
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
    for (const e of entries) if (e.isFile() && e.name.endsWith(".md")) await add(path.join(e.parentPath, e.name));
    return parts.sort().join("\n");
  }

  async load(): Promise<{ project: Project; model: Model }> {
    const sig = await this.signature();
    if (!this.cached || sig !== this.sig) {
      const project = await loadProject(this.root);
      this.cached = { project, model: new Model(project) };
      this.sig = sig;
    }
    return this.cached;
  }

  invalidate() {
    this.cached = null;
  }
}

function requirePart(model: Model, id: string): Part {
  const p = model.parts.get(id);
  if (!p) throw new OpError(`部件「${id}」不存在。用 search 查找，或用 overview 看顶层部件`);
  return p;
}

// ---------- 读 ----------

export async function overview(ws: Workspace) {
  const { project, model } = await ws.load();
  const r = checkProject(project);
  const root = computeView(model, ROOT);
  return {
    project: project.config.name,
    parts: model.parts.size,
    links: model.links.length,
    errors: r.errors.length,
    warnings: r.warnings.length,
    kinds: project.config.kinds.map((k) => `${k.id}=${k.label}`).join(", "),
    link_types: project.config.link_types.map((t) => `${t.id}=${t.label}`).join(", "),
    statuses: project.config.statuses.map((s) => `${s.id}=${s.label}`).join(", "),
    top: root.children.map(l0Line),
    rollups: root.edges.map((e) => `${edgeText(e)}（共 ${e.count}，直接 ${e.direct}）`),
    next: "对相关部件用 get_part（lod 1）；要看某个部件内部的结构用 get_view；改动前用 impact 看影响范围",
  };
}

/**
 * 一条线的文字：一对部件只有一条线，两个方向分开写，例如
 * "A → B: 驻守×1；B → A: 拥有×2"，不把反方向的连接写到同一个箭头下
 */
export function edgeText(e: ViewEdge): string {
  const part = (back: boolean) => {
    const ls = e.labels.filter((l) => !!l.back === back);
    if (!ls.length) return "";
    const [a, b] = back ? [e.target, e.source] : [e.source, e.target];
    return `${a} → ${b}: ${ls.map((l) => `${l.text}×${l.count}`).join("、")}`;
  };
  return [part(false), part(true)].filter(Boolean).join("；");
}

const linkLine = (l: L1["outgoing"][number], arrow: string) =>
  `${arrow} ${l.other} ${l.display}${l.value ? `=${l.value}` : ""}${l.card ? ` [${l.card}]` : ""}${l.status ? ` (${l.status})` : ""}${l.implicit ? " (由矩阵推出)" : ""}${l.note ? ` — ${l.note}` : ""}`;

export async function getPart(ws: Workspace, id: string, lod: 1 | 2 = 1, section?: string) {
  const { model } = await ws.load();
  const p = requirePart(model, id);
  if (lod === 2) {
    const r = l2(p, section);
    if (!r) throw new OpError(`「${id}」没有小节「${section}」。小节：${p.sections.map((s) => s.heading || "（开头）").join("、") || "无"}`);
    return { id, base_hash: p.hash, file: p.file, section: section ?? null, text: r.text };
  }
  const x = l1(model, p);
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x.fields)) if (!["id", "links", "summary"].includes(k)) fields[k] = v;
  return {
    id,
    base_hash: p.hash,
    file: p.file,
    line: l0Line(x),
    path: [...x.breadcrumb.map((b) => b.id), id].join(" / "),
    fields,
    children: x.childList.map(l0Line),
    outgoing: x.outgoing.map((l) => linkLine(l, "→")),
    incoming: x.incoming.map((l) => linkLine(l, "←")),
    self: x.selfLinks.map((l) => linkLine(l, "↺")),
    sections: x.sections.map((s) => `${s.heading || "（开头）"} ${s.chars}字`),
    next: "要看正文用 get_part（lod 2，可以只取一节）；修改用 update_part 并带上 base_hash",
  };
}

export async function getView(ws: Workspace, id?: string) {
  const { model } = await ws.load();
  const vid = id && id !== ROOT ? (requirePart(model, id), id) : ROOT;
  const v = computeView(model, vid);
  const edge = (e: (typeof v.edges)[number]) => `${edgeText(e)}${e.rollup ? `（汇总，直接 ${e.direct}）` : ""}`;
  const out: Record<string, unknown> = {
    id: vid,
    children: v.children.map(l0Line),
    edges: v.edges.map(edge),
    externals: v.externals.map((x) => `${x.ancestor ? "上级" : "外部"} ${l0Line(x)}`),
    external_edges: v.externalEdges.map(edge),
    focus_links: v.focusLinks.map((f) => `${f.link.from} ${f.link.text} ${f.link.to}（子部件 ${f.child}）`),
    hidden_in_children: v.hiddenInChildren,
  };
  if (v.matrix) {
    const m = v.matrix;
    out.matrix = {
      rows: m.rowsEnum,
      cols: m.colsEnum,
      link_type: m.linkType,
      blank: m.blank ?? null,
      header: ["", ...m.cols.map((c) => c.id)].join(" | "),
      table: m.rows.map((r) => [r.id, ...m.cols.map((c) => m.cells.find((z) => z.row === r.id && z.col === c.id)?.value ?? "")].join(" | ")),
    };
  }
  return out;
}

export interface ImpactArgs {
  id: string;
  depth?: number;
  direction?: "out" | "in" | "both";
  include_parent?: boolean;
  include_mentions?: boolean;
  cursor?: string;
}

/** 影响范围：沿连接（含矩阵推出的隐含连接）走 depth 步；可选把父子关系、[[提及]] 也算进去 */
export async function impact(ws: Workspace, a: ImpactArgs) {
  const { model } = await ws.load();
  requirePart(model, a.id);
  const depth = Math.max(1, Math.min(6, a.depth ?? 2));
  const dir = a.direction ?? "both";
  const steps = (id: string): { to: string; via: string }[] => {
    const out: { to: string; via: string }[] = [];
    if (dir !== "in") for (const l of model.outgoing(id)) if (l.to !== id) out.push({ to: l.to, via: `—${model.linkText(l)}${l.implicit ? "（矩阵）" : ""}→` });
    if (dir !== "out") for (const l of model.incoming(id)) if (l.from !== id) out.push({ to: l.from, via: `←${model.linkText(l)}${l.implicit ? "（矩阵）" : ""}—` });
    if (a.include_parent) {
      const par = model.parentOf(id);
      if (par !== ROOT) out.push({ to: par, via: "—父部件→" });
      for (const c of model.childrenOf(id)) out.push({ to: c.id, via: "—子部件→" });
    }
    if (a.include_mentions) {
      const p = model.parts.get(id)!;
      if (dir !== "in") for (const m of p.mentions) if (model.parts.has(m)) out.push({ to: m, via: "—提及→" });
      if (dir !== "out") for (const q of model.parts.values()) if (q.mentions.includes(id)) out.push({ to: q.id, via: "←提及—" });
    }
    return out;
  };
  const seen = new Map<string, { distance: number; path: string }>([[a.id, { distance: 0, path: a.id }]]);
  let frontier = [a.id];
  for (let d = 1; d <= depth && frontier.length; d++) {
    const next: string[] = [];
    for (const id of frontier)
      for (const s of steps(id)) {
        if (seen.has(s.to)) continue;
        seen.set(s.to, { distance: d, path: `${seen.get(id)!.path} ${s.via} ${s.to}` });
        next.push(s.to);
      }
    frontier = next;
  }
  const reached = [...seen.entries()]
    .filter(([id]) => id !== a.id)
    .sort((x, y) => x[1].distance - y[1].distance || (x[0] < y[0] ? -1 : 1))
    .map(([id, s]) => ({ distance: s.distance, part: l0Line(l0(model, model.parts.get(id)!)), path: s.path }));
  // 规则矩阵：起点（或它的父部件）是矩阵的行 / 列集合时，单独提醒
  const p = model.parts.get(a.id)!;
  const matrices: string[] = [];
  for (const r of model.parts.values()) {
    const m = r.matrix;
    if (!m) continue;
    for (const [side, target] of [["行", m.rows], ["列", m.cols]] as const)
      if (target === a.id || target === p.parent) matrices.push(`${r.id}：${a.id === target ? "本部件是矩阵的" : "父部件是矩阵的"}${side}集合（格子类型 ${m.link_type}）`);
  }
  return { id: a.id, depth, direction: dir, matrices, ...paginate(reached, a.cursor) };
}

export interface SearchArgs {
  query?: string;
  kind?: string;
  status?: string;
  tag?: string;
  cursor?: string;
}

export async function search(ws: Workspace, a: SearchArgs) {
  const { model } = await ws.load();
  const q = (a.query ?? "").trim().toLowerCase();
  const hits: { part: string; hit?: string }[] = [];
  for (const p of model.parts.values()) {
    if (a.kind && p.kind !== a.kind) continue;
    if (a.status && p.status !== a.status) continue;
    if (a.tag && !p.tags.includes(a.tag)) continue;
    let hit: string | undefined;
    if (q) {
      const fields = [p.id, p.name ?? "", p.summary];
      if (!fields.some((f) => f.toLowerCase().includes(q))) {
        const i = p.body.toLowerCase().indexOf(q);
        if (i < 0) continue;
        hit = p.body.slice(Math.max(0, i - 30), i + q.length + 30).replace(/\s+/g, " ").trim();
      }
    }
    hits.push(hit ? { part: l0Line(l0(model, p)), hit } : { part: l0Line(l0(model, p)) });
  }
  return { query: a.query ?? "", ...paginate(hits, a.cursor) };
}

export async function check(ws: Workspace, cursor?: string) {
  const { project } = await ws.load();
  const r = checkProject(project);
  const all = [...r.errors, ...r.warnings].map(issueLine);
  return { errors: r.errors.length, warnings: r.warnings.length, ...paginate(all, cursor) };
}

// ---------- 清单（§9） ----------

/** 展开清单：通用问题 + 类型清单；{ run: kind, for_each: 子部件 } 对每个该类型的子部件再走一遍那个类型的清单 */
export function expandChecklist(model: Model, part: Part): string[] {
  const { config } = model.project;
  const kindOf = (id: string) => config.kinds.find((k) => k.id === id);
  const out: string[] = config.checklist_global.filter((x): x is string => typeof x === "string").map((q) => `[通用] ${q}`);
  const kind = kindOf(part.kind);
  const walk = (items: ChecklistItem[] | undefined, label: string, owner: Part, seen: Set<string>) => {
    for (const item of items ?? []) {
      if (typeof item === "string") {
        out.push(`[${label}] ${item}`);
        continue;
      }
      const k = kindOf(item.run);
      if (!k || seen.has(k.id)) continue;
      const kids = model.childrenOf(owner.id).filter((c) => c.kind === k.id);
      if (!kids.length) out.push(`[${label}] 对每个「${k.label}」子部件走一遍「${k.label}」清单（目前没有这类子部件）`);
      for (const c of kids) walk(k.checklist, `${c.id} · ${k.label}`, c, new Set([...seen, k.id]));
    }
  };
  if (kind) walk(kind.checklist, kind.label, part, new Set([kind.id]));
  return out;
}

/** 新部件的父部件是某个规则矩阵的行 / 列集合时，提醒要补的格子 */
export function matrixHints(model: Model, part: Part): string[] {
  const hints: string[] = [];
  for (const r of model.parts.values()) {
    const m = r.matrix;
    if (!m || !part.parent) continue;
    const md = matrixData(model, r);
    if (!md) continue;
    if (m.rows === part.parent) {
      const filled = md.cells.filter((c) => c.row === part.id && c.links.length).length;
      const missing = md.cols.length - filled;
      if (missing > 0)
        hints.push(
          `规则「${r.id}」的矩阵多了一行「${part.id}」：${missing} 格还空着${m.blank ? `（空白表示「${m.blank}」）` : ""}。在 ${part.id} 的 links 里写 { to: <${m.cols}的取值>, type: ${m.link_type}, value: … }；列：${md.cols.map((c) => c.id).join("、")}`,
        );
    }
    if (m.cols === part.parent) {
      const filled = md.cells.filter((c) => c.col === part.id && c.links.length).length;
      const missing = md.rows.length - filled;
      if (missing > 0)
        hints.push(
          `规则「${r.id}」的矩阵多了一列「${part.id}」：${missing} 格还空着${m.blank ? `（空白表示「${m.blank}」）` : ""}。在每个行取值（${md.rows.map((x) => x.id).join("、")}）的 links 里写 { to: ${part.id}, type: ${m.link_type}, value: … }`,
        );
    }
  }
  return hints;
}

// ---------- 写（§8：写前写后各校验一次，只拒绝新引入的错误；原子写入） ----------

/** 原子写入：先写同目录下的临时文件（以 . 开头，监听会忽略），再改名替换 */
export async function writeAtomic(file: string, content: string): Promise<void> {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  await writeFile(tmp, content);
  try {
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}

const RESERVED = new Set(["id", "kind", "parent", "summary", "name", "status", "order", "tags", "links", "matrix"]);

function serialize(fields: Record<string, unknown>, body: string): string {
  const doc = parseDocument("{}");
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) doc.set(k, v);
  const yamlText = doc.toString().replace(/^\{\}\n?/, "");
  return `---\n${yamlText}---\n${body.startsWith("\n") || body === "" ? body : `\n${body}`}`;
}

/** 校验对比：返回本次新引入的错误和警告 */
async function validateChange(ws: Workspace, before: Issue[]) {
  ws.invalidate();
  const { project, model } = await ws.load();
  const after = checkProject(project);
  const old = new Set(before.map(issueKey));
  return {
    model,
    newErrors: after.errors.filter((i) => !old.has(issueKey(i))),
    newWarnings: after.warnings.filter((i) => !old.has(issueKey(i))),
    remainingErrors: after.errors.length,
  };
}

export interface CreateArgs {
  id: string;
  kind: string;
  summary: string;
  parent?: string;
  name?: string;
  status?: string;
  order?: number;
  tags?: string[];
  links?: Record<string, unknown>[];
  matrix?: Record<string, unknown>;
  /** 其他字段，原样写入 */
  fields?: Record<string, unknown>;
  body?: string;
}

export async function createPart(ws: Workspace, a: CreateArgs) {
  const { project, model } = await ws.load();
  if (model.parts.has(a.id)) throw new OpError(`部件「${a.id}」已经存在（${model.parts.get(a.id)!.file}）。要修改用 update_part`);
  if (!/^[\p{L}\p{N}\p{M}_-]+$/u.test(a.id) || a.id === "root") throw new OpError(`id「${a.id}」不合法：只允许中文、英文、数字、- 和 _，不能是 root`);
  const before = checkProject(project);
  // 文件放在父部件文件所在的文件夹，方便人整理（文件夹不表达语义）
  const parentFile = a.parent ? model.parts.get(a.parent)?.file : undefined;
  const dir = parentFile ? path.dirname(path.join(ws.root, parentFile)) : path.join(ws.root, PARTS_DIR);
  const file = path.join(dir, `${a.id}.md`);
  if (await stat(file).catch(() => null)) throw new OpError(`文件 ${path.relative(ws.root, file)} 已经存在`);
  const fields: Record<string, unknown> = { id: a.id, name: a.name, kind: a.kind, parent: a.parent, summary: a.summary, status: a.status, order: a.order, tags: a.tags?.length ? a.tags : undefined };
  for (const [k, v] of Object.entries(a.fields ?? {})) if (!RESERVED.has(k)) fields[k] = v;
  if (a.matrix) fields.matrix = a.matrix;
  if (a.links?.length) fields.links = a.links;
  await writeAtomic(file, serialize(fields, a.body ?? ""));
  const v = await validateChange(ws, [...before.errors, ...before.warnings]);
  if (v.newErrors.length) {
    await rm(file, { force: true });
    ws.invalidate();
    return { ok: false, rejected: "本次写入会引入新的错误，已撤销", errors: v.newErrors.map(issueLine) };
  }
  const p = v.model.parts.get(a.id)!;
  return {
    ok: true,
    file: path.relative(ws.root, file),
    base_hash: p.hash,
    part: compactL1(v.model, p),
    new_warnings: v.newWarnings.map(issueLine),
    existing_errors: v.remainingErrors,
    matrix_hints: matrixHints(v.model, p),
    checklist: expandChecklist(v.model, p),
    next: "逐条回答 checklist；matrix_hints 里的格子用 update_part 补 links",
  };
}

export interface UpdateArgs {
  id: string;
  base_hash: string;
  /** 要改的字段；值为 null 表示删除该字段。不能改 id（改名工具以后提供） */
  fields?: Record<string, unknown>;
  /** 只改一节正文：替换「## heading」下的内容，没有这一节就追加 */
  section?: { heading: string; text: string };
  /** 替换整篇正文 */
  body?: string;
}

/** 替换或追加一节（二级标题），代码块里的 ## 不算 */
export function replaceSection(body: string, heading: string, text: string): string {
  const lines = body.split("\n");
  let fence: string | null = null;
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const f = /^\s*(```|~~~)/.exec(lines[i]);
    if (f) fence = fence === null ? f[1] : f[1] === fence ? null : fence;
    const h = fence === null ? /^##[ \t]+(.+?)[ \t#]*$/.exec(lines[i]) : null;
    if (!h) continue;
    if (start >= 0) {
      end = i;
      break;
    }
    if (h[1].trim() === heading) start = i;
  }
  const block = [`## ${heading}`, "", text.trim(), ""];
  if (start < 0) return `${body.replace(/\s*$/, "")}\n\n${block.join("\n")}`;
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join("\n");
}

export async function updatePart(ws: Workspace, a: UpdateArgs) {
  const { project, model } = await ws.load();
  const p = requirePart(model, a.id);
  const file = path.join(ws.root, p.file);
  const original = await readFile(file, "utf8");
  if (sha256(original) !== a.base_hash)
    return { ok: false, rejected: "文件在你读取之后被改过（base_hash 不符），没有写入。基于下面的最新内容重新修改", base_hash: sha256(original), text: original };
  if (a.fields && "id" in a.fields && a.fields.id !== a.id) throw new OpError("不能用 update_part 改 id（会破坏引用）；改名工具以后提供");
  if (!a.fields && !a.section && a.body === undefined) throw new OpError("没有要改的内容：传 fields、section 或 body");
  const fm = splitFrontmatter(original);
  if (!fm) throw new OpError(`${p.file} 开头没有 YAML，无法修改`);
  const doc = parseDocument(fm.yaml);
  for (const [k, v] of Object.entries(a.fields ?? {})) {
    if (v === null) doc.delete(k);
    else doc.set(k, v);
  }
  let body = fm.body;
  if (a.body !== undefined) body = a.body.startsWith("\n") ? a.body : `\n${a.body}`;
  if (a.section) body = replaceSection(body, a.section.heading, a.section.text);
  const next = `---\n${doc.toString()}---\n${body}`;
  const before = checkProject(project);
  await writeAtomic(file, next);
  const v = await validateChange(ws, [...before.errors, ...before.warnings]);
  if (v.newErrors.length) {
    await writeAtomic(file, original);
    ws.invalidate();
    return { ok: false, rejected: "本次修改会引入新的错误，已恢复原文件", errors: v.newErrors.map(issueLine), base_hash: sha256(original) };
  }
  const np = v.model.parts.get(a.id)!;
  return {
    ok: true,
    base_hash: np.hash,
    part: compactL1(v.model, np),
    new_warnings: v.newWarnings.map(issueLine),
    existing_errors: v.remainingErrors,
    matrix_hints: matrixHints(v.model, np),
    checklist: expandChecklist(v.model, np),
  };
}

function compactL1(model: Model, p: Part) {
  const x = l1(model, p);
  return {
    line: l0Line(x),
    outgoing: x.outgoing.map((l) => linkLine(l, "→")),
    incoming: x.incoming.length,
    self: x.selfLinks.map((l) => linkLine(l, "↺")),
    sections: x.sections.map((s) => `${s.heading || "（开头）"} ${s.chars}字`),
  };
}
