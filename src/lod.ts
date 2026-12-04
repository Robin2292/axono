// 三层颗粒度 L0 / L1 / L2（规范 §6）
import { Model, ROOT } from "./model.js";
import type { Link, Part } from "./types.js";

export interface L0 {
  id: string;
  name: string;
  kind: string;
  kindLabel: string;
  status?: string;
  /** 摘要，截成一行 */
  summary: string;
  /** 直接子部件数量 */
  children: number;
  /** 两端都在子树内（含自己）的连接数 */
  internalLinks: number;
  /** 一端在子树内、另一端在子树外的连接数 */
  externalLinks: number;
}

export interface LinkRef {
  key: string;
  from: string;
  to: string;
  type: string;
  /** 正向显示文字（label 或类型的 label） */
  text: string;
  label?: string;
  value?: string;
  card?: string;
  status?: string;
  note?: string;
  extra?: Record<string, unknown>;
  /** 由 matrix 推出的隐含连接 */
  implicit?: boolean;
}

export interface L1Link extends LinkRef {
  /** 对方部件 */
  other: string;
  otherName: string;
  /** 本方向的显示文字：出去的连接用正向文字，进来的用反向文字 */
  display: string;
}

export interface L1 extends L0 {
  parent?: string;
  /** 从顶层到父部件 */
  breadcrumb: { id: string; name: string }[];
  /** 全部 YAML 字段，原样 */
  fields: Record<string, unknown>;
  tags: string[];
  childList: L0[];
  /** 出去的连接（不含自连接） */
  outgoing: L1Link[];
  /** 进来的连接（不含自连接） */
  incoming: L1Link[];
  /** §7.5 自身关系：连向自己的连接，不画线，只在这里列出 */
  selfLinks: L1Link[];
  sections: { heading: string; chars: number }[];
  mentions: string[];
  file: string;
  hash: string;
}

export interface L2 {
  id: string;
  file: string;
  hash: string;
  /** 请求的小节；不写为整篇正文 */
  section?: string;
  text: string;
}

export function linkRef(model: Model, l: Link): LinkRef {
  const r: LinkRef = { key: l.key, from: l.from, to: l.to, type: l.type, text: model.linkText(l) };
  if (l.label !== undefined) r.label = l.label;
  if (l.value !== undefined) r.value = l.value;
  if (l.card !== undefined) r.card = l.card;
  if (l.status !== undefined) r.status = l.status;
  if (l.note !== undefined) r.note = l.note;
  if (Object.keys(l.extra).length > 0) r.extra = l.extra;
  if (l.implicit) r.implicit = true;
  return r;
}

/** 子树内外的连接计数 */
export function linkCounts(model: Model, id: string): { internal: number; external: number } {
  let internal = 0;
  let external = 0;
  for (const l of model.links) {
    const a = model.inSubtree(l.from, id);
    const b = model.inSubtree(l.to, id);
    if (a && b) internal++;
    else if (a || b) external++;
  }
  return { internal, external };
}

export function l0(model: Model, part: Part): L0 {
  const counts = linkCounts(model, part.id);
  const kind = model.project.config.kinds.find((k) => k.id === part.kind);
  const r: L0 = {
    id: part.id,
    name: part.name ?? part.id,
    kind: part.kind,
    kindLabel: kind?.label ?? part.kind,
    summary: part.summary.split(/\r?\n/)[0].trim(),
    children: model.childrenOf(part.id).length,
    internalLinks: counts.internal,
    externalLinks: counts.external,
  };
  if (part.status !== undefined) r.status = part.status;
  return r;
}

export function l1(model: Model, part: Part): L1 {
  const self = model.outgoing(part.id).filter((l) => l.to === part.id);
  const selfLinks = self.map<L1Link>((l) => ({
    ...linkRef(model, l),
    other: l.to,
    otherName: model.displayName(l.to),
    display: model.linkText(l),
  }));
  const outgoing = model.outgoing(part.id).filter((l) => l.to !== part.id).map<L1Link>((l) => ({
    ...linkRef(model, l),
    other: l.to,
    otherName: model.displayName(l.to),
    display: model.linkText(l),
  }));
  const incoming = model.incoming(part.id).filter((l) => l.from !== part.id).map<L1Link>((l) => ({
    ...linkRef(model, l),
    other: l.from,
    otherName: model.displayName(l.from),
    display: model.inverseText(l),
  }));
  const parent = model.parentOf(part.id);
  const r: L1 = {
    ...l0(model, part),
    breadcrumb: model.ancestors(part.id).map((id) => ({ id, name: model.displayName(id) })),
    fields: part.fields,
    tags: part.tags,
    childList: model.childrenOf(part.id).map((c) => l0(model, c)),
    outgoing,
    incoming,
    selfLinks,
    sections: part.sections.map((s) => ({ heading: s.heading, chars: s.chars })),
    mentions: part.mentions,
    file: part.file,
    hash: part.hash,
  };
  if (parent !== ROOT) r.parent = parent;
  return r;
}

export function l2(part: Part, section?: string): L2 | undefined {
  if (section === undefined) return { id: part.id, file: part.file, hash: part.hash, text: part.body };
  const s = part.sections.find((x) => x.heading === section);
  if (!s) return undefined;
  return { id: part.id, file: part.file, hash: part.hash, section, text: s.text };
}
