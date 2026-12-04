// 查看器的纯逻辑（不依赖 React 和 DOM），单元测试覆盖这里
import type { ProjectIndex } from "./data";
import type { ViewJson, ViewLayout } from "./types";

export function edgeStatus(links: { status?: string }[]): "v1" | "later" | "never" {
  const st = links.map((l) => l.status || "v1");
  if (st.every((x) => x === "never")) return "never";
  if (st.every((x) => x === "later" || x === "never")) return "later";
  return "v1";
}

/** 按容器比例挑布局方向：缩放后字更大的那个 */
export function pickLayout(v: ViewJson, w: number, h: number): ViewLayout {
  const all = Object.values(v.layouts ?? { RIGHT: v.layout }).filter(Boolean) as ViewLayout[];
  const score = (L: ViewLayout) => Math.min(w / L.width, h / L.height);
  return all.reduce((best, L) => (score(L) > score(best) + 0.02 ? L : best), all[0]);
}

export type LayoutDir = "RIGHT" | "DOWN";

/** 挑方向（只在进入视图、或者尺寸大幅变化时调用一次） */
export function pickDirection(v: ViewJson, w: number, h: number): LayoutDir {
  const L = pickLayout(v, w, h);
  const hit = Object.entries(v.layouts ?? {}).find(([, x]) => x === L);
  return (hit?.[0] as LayoutDir | undefined) ?? "RIGHT";
}

export function layoutFor(v: ViewJson, dir: LayoutDir): ViewLayout {
  return v.layouts?.[dir] ?? v.layout;
}

/**
 * 尺寸变化大到要重新挑方向吗：横竖翻转、跨过手机宽度（720）、宽或高变化超过 1.5 倍。
 * 打开浮窗、拖一下窗口边这类小变化不算，方向和卡片位置保持不变
 */
export function needsRedecide(prev: { w: number; h: number }, next: { w: number; h: number }): boolean {
  if (prev.w > prev.h !== next.w > next.h) return true;
  if (prev.w < 720 !== next.w < 720) return true;
  const big = (a: number, b: number) => a > 0 && (b / a > 1.5 || a / b > 1.5);
  return big(prev.w, next.w) || big(prev.h, next.h);
}

/**
 * 卡片被浮窗挡住时，只平移画布（不缩放、不重排）让它露出来。
 * card：卡片在画布坐标里的框；free：画布容器里没被挡住的区域（容器坐标）。不需要动时返回 null
 */
export function revealViewport(
  card: { x: number; y: number; width: number; height: number },
  free: { left: number; top: number; right: number; bottom: number },
  vp: Viewport,
  margin = 16,
): Viewport | null {
  const sx = vp.x + card.x * vp.zoom;
  const sy = vp.y + card.y * vp.zoom;
  const sw = card.width * vp.zoom;
  const sh = card.height * vp.zoom;
  const shift = (start: number, size: number, lo: number, hi: number): number => {
    if (start >= lo + margin && start + size <= hi - margin) return 0;
    if (size > hi - lo - 2 * margin) return lo + margin - start; // 放不下：对齐开头
    return start < lo + margin ? lo + margin - start : hi - margin - (start + size);
  };
  const dx = shift(sx, sw, free.left, free.right);
  const dy = shift(sy, sh, free.top, free.bottom);
  if (dx === 0 && dy === 0) return null;
  return { x: vp.x + dx, y: vp.y + dy, zoom: vp.zoom };
}

/** 卡片在屏幕上的框（视口坐标） */
export type Anchor = { left: number; top: number; right: number; bottom: number };


/**
 * 预览框放在卡片哪一边、多大（不盖住卡片本身）：想要 want 那么大；在下、上、右、左四边里挑放得最大的一边（一样大时按这个顺序），
 * 放不下就按比例缩小，保证不盖住卡片
 */
export function peekPlacement(a: Anchor, want: { w: number; h: number }, vw: number, vh: number, gap = 8, margin = 8): { left: number; top: number; w: number; h: number; side: "below" | "above" | "right" | "left" } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const room = {
    below: { w: vw - 2 * margin, h: vh - margin - a.bottom - gap },
    above: { w: vw - 2 * margin, h: a.top - gap - margin },
    right: { w: vw - margin - a.right - gap, h: vh - 2 * margin },
    left: { w: a.left - gap - margin, h: vh - 2 * margin },
  };
  let side: keyof typeof room = "below";
  let best = -1;
  for (const k of ["below", "above", "right", "left"] as const) {
    const sc = Math.min(1, room[k].w / want.w, room[k].h / want.h);
    if (sc > best + 1e-6) [side, best] = [k, sc];
  }
  const sc = Math.max(0.2, best);
  const w = Math.round(want.w * sc);
  const h = Math.round(want.h * sc);
  if (side === "below") return { side, w, h, left: clamp(a.left, margin, vw - margin - w), top: a.bottom + gap };
  if (side === "above") return { side, w, h, left: clamp(a.left, margin, vw - margin - w), top: a.top - gap - h };
  if (side === "right") return { side, w, h, left: a.right + gap, top: clamp(a.top, margin, vh - margin - h) };
  return { side, w, h, left: a.left - gap - w, top: clamp(a.top, margin, vh - margin - h) };
}

/** 全部视图页的路由 id（部件 id 不能含冒号，不会撞上） */
export const ALL_VIEWS = ":all";

export interface ViewEntry {
  id: string;
  name: string;
  /** 0 是根视图，顶层部件是 1 */
  depth: number;
  /** 从顶层到父部件的名字 */
  path: string[];
  summary: string;
  kind?: string;
  kindLabel?: string;
  children: number;
  links: number;
}

/** 所有能打开的视图（根视图 + 有子部件的部件），按树的深度优先顺序 */
export function viewList(index: Pick<ProjectIndex, "name" | "parts" | "byId" | "top">): ViewEntry[] {
  const out: ViewEntry[] = [{ id: "root", name: "总览", depth: 0, path: [], summary: index.name, children: index.top.length, links: 0 }];
  for (const p of index.parts) {
    if (!p.hasView || p.children === 0) continue;
    const path: string[] = [];
    for (let x = p.parent; x; x = index.byId.get(x)?.parent) path.unshift(index.byId.get(x)?.name ?? x);
    out.push({ id: p.id, name: p.name, depth: path.length + 1, path, summary: p.summary, kind: p.kind, kindLabel: p.kindLabel, children: p.children, links: p.internalLinks });
  }
  return out;
}

/**
 * 按名字、id、摘要、路径筛选视图（不分大小写，空格分开的每个词都要出现）。
 * 排序：名字完全相同 → 名字开头 → 名字里有 → 只在摘要或路径里有；同一档保持树的顺序
 */
export function filterViews(list: ViewEntry[], query: string): ViewEntry[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const rank = (v: ViewEntry) => {
    const n = v.name.toLowerCase();
    return n === q || v.id.toLowerCase() === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
  };
  return list
    .filter((v) => {
      const hay = [v.name, v.id, v.summary, ...v.path].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .map((v, k) => ({ v, k, r: rank(v) }))
    .sort((a, b) => a.r - b.r || a.k - b.k)
    .map((x) => x.v);
}

/** 只有一个顶层部件、并且能进入时，根视图直接显示它的子视图（面包屑仍从"总览"开始） */
export function effectiveView(index: Pick<ProjectIndex, "top" | "byId">, view: string): string {
  if (view === ALL_VIEWS) return view;
  if (view !== "root") return index.byId.has(view) ? view : "root";
  if (index.top.length !== 1) return "root";
  const p = index.byId.get(index.top[0]);
  return p && p.hasView && p.children > 0 ? p.id : "root";
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/**
 * fit-to-view：边距按内容多少调整（方框少时留白多一些，多时少一些）；最大放大 1.6 倍。
 * 整张图要缩到小于可读下限（0.55）时不再缩小，保持可读并从左上角开始（可以平移看其余部分）
 */
export function fitViewport(L: { width: number; height: number }, w: number, h: number, boxes: number): Viewport {
  const pad = boxes <= 3 ? 0.14 : boxes <= 8 ? 0.09 : 0.05;
  const MAX = 1.6;
  const READABLE = 0.55;
  const aw = w * (1 - 2 * pad);
  const ah = h * (1 - 2 * pad);
  let zoom = Math.min(MAX, aw / L.width, ah / L.height);
  if (zoom >= READABLE) return { zoom, x: (w - L.width * zoom) / 2, y: (h - L.height * zoom) / 2 };
  zoom = READABLE;
  const x = L.width * zoom <= w ? (w - L.width * zoom) / 2 : 24;
  const y = L.height * zoom <= h ? (h - L.height * zoom) / 2 : 24;
  return { zoom, x, y };
}

export type Dir = "up" | "down" | "left" | "right";

/** 方向键：在那个方向上找最近的方框（主方向距离 + 2 倍侧向偏移） */
export function nearestInDirection(boxes: Record<string, { x: number; y: number; width: number; height: number }>, from: string, dir: Dir): string | null {
  const a = boxes[from];
  if (!a) return null;
  const ax = a.x + a.width / 2;
  const ay = a.y + a.height / 2;
  let best: string | null = null;
  let score = Infinity;
  for (const [id, b] of Object.entries(boxes)) {
    if (id === from) continue;
    const dx = b.x + b.width / 2 - ax;
    const dy = b.y + b.height / 2 - ay;
    const [main, side] = dir === "right" ? [dx, dy] : dir === "left" ? [-dx, dy] : dir === "down" ? [dy, dx] : [-dy, dx];
    if (main <= 1) continue;
    const s = main + 2 * Math.abs(side);
    if (s < score) {
      score = s;
      best = id;
    }
  }
  return best;
}

export interface GraphModel {
  key: string;
  nodes: { id: string; r: number; depth: number; outside: boolean }[];
  edges: { id: string; source: string; target: string; kind: "link" | "tree"; status: "v1" | "later" | "never"; text: string }[];
  adjacency: Map<string, Set<string>>;
}

/** 子树里的部件 + 连接另一端在子树外的部件（淡显）；父子关系画成很淡的细线，帮助成团 */
export function buildGraph(index: ProjectIndex, viewId: string): GraphModel {
  const inScope = new Map<string, number>();
  const walk = (id: string, depth: number) => {
    for (const c of index.childrenOf.get(id) ?? []) {
      inScope.set(c, depth);
      walk(c, depth + 1);
    }
  };
  if (viewId !== "root") inScope.set(viewId, 0);
  walk(viewId, viewId === "root" ? 0 : 1);
  const outside = new Set<string>();
  const pairs = new Map<string, GraphModel["edges"][number] & { statuses: string[]; texts: string[] }>();
  for (const id of inScope.keys()) {
    for (const l of index.byId.get(id)!.links) {
      if (l.to === l.from) continue;
      if (!inScope.has(l.to)) outside.add(l.to);
      const key = `${l.from}->${l.to}`;
      const e = pairs.get(key) ?? { id: `g:${key}`, source: l.from, target: l.to, kind: "link" as const, status: "v1" as const, text: "", statuses: [], texts: [] };
      e.statuses.push(l.status ?? "v1");
      e.texts.push(l.text);
      pairs.set(key, e);
    }
  }
  // 子树外的部件连进来的线
  for (const p of index.parts)
    if (!inScope.has(p.id))
      for (const l of p.links)
        if (inScope.has(l.to)) {
          outside.add(p.id);
          const key = `${l.from}->${l.to}`;
          const e = pairs.get(key) ?? { id: `g:${key}`, source: l.from, target: l.to, kind: "link" as const, status: "v1" as const, text: "", statuses: [], texts: [] };
          e.statuses.push(l.status ?? "v1");
          e.texts.push(l.text);
          pairs.set(key, e);
        }
  const edges: GraphModel["edges"] = [...pairs.values()].map(({ statuses, texts, ...e }) => ({
    ...e,
    status: statuses.every((s) => s === "never") ? "never" : statuses.every((s) => s !== "v1") ? "later" : "v1",
    text: [...new Set(texts)].join("、"),
  }));
  for (const id of inScope.keys()) {
    const p = index.byId.get(id)!;
    if (p.parent && inScope.has(p.parent)) edges.push({ id: `t:${id}`, source: p.parent, target: id, kind: "tree", status: "v1", text: "" });
  }
  const adjacency = new Map<string, Set<string>>();
  const rel = (a: string, b: string) => (adjacency.get(a) ?? adjacency.set(a, new Set()).get(a)!).add(b);
  for (const e of edges) {
    if (e.kind === "tree") continue;
    rel(e.source, e.target);
    rel(e.target, e.source);
    rel(e.source, e.id);
    rel(e.target, e.id);
    rel(e.id, e.source);
    rel(e.id, e.target);
  }
  const degree = (id: string) => adjacency.get(id)?.size ?? 0;
  const nodes = [
    ...[...inScope].map(([id, depth]) => {
      const p = index.byId.get(id)!;
      return { id, depth, outside: false, r: Math.min(22, 6 + Math.sqrt(p.children) * 3.2 + Math.min(4, degree(id) * 0.25)) };
    }),
    ...[...outside].map((id) => ({ id, depth: 3, outside: true, r: 6 })),
  ];
  return { key: `${index.version}:${viewId}`, nodes, edges, adjacency };
}


// ---------- 路由（地址 # 后面的状态） ----------
export type Pop = { kind: "part"; id: string; tab: string; open: string[] } | { kind: "edge"; view: string; edge: string };
export interface Route {
  mode: "diagram" | "graph";
  view: string;
  pops: Pop[];
}
export const EMPTY_ROUTE: Route = { mode: "diagram", view: "root", pops: [] };

export function routeFromHash(hash: string): Route {
  try {
    const raw = decodeURIComponent(hash.replace(/^#/, ""));
    if (!raw) return EMPTY_ROUTE;
    const r = JSON.parse(raw);
    return { mode: r.mode === "graph" ? "graph" : "diagram", view: typeof r.view === "string" ? r.view : "root", pops: Array.isArray(r.pops) ? r.pops : [] };
  } catch {
    return EMPTY_ROUTE;
  }
}
export const routeKey = (r: Route) => JSON.stringify(r);
export const routeHash = (r: Route) => `#${encodeURIComponent(routeKey(r))}`;

/**
 * 导航用哪种方式：目标和当前一样 → 不动；替换当前记录 → replace；
 * 目标正好是历史里的上一条 → back（和浏览器返回手势走同一条路径）；否则 push
 */
export function navAction(trail: string[], at: number, nextKey: string, push: boolean): "none" | "replace" | "back" | "push" {
  if (trail[at] === nextKey) return "none";
  if (!push) return "replace";
  if (at > 0 && trail[at - 1] === nextKey) return "back";
  return "push";
}
