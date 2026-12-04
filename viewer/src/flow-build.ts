// 结构图的节点和连线：由视图数据和引擎算好的布局生成（结构图和悬停预览共用）
import { CardNode, FrameNode, NoteNode, RoutedEdge, type CardNodeT, type FrameNodeT, type NoteNodeT, type RoutedEdgeT } from "./flow-parts";
import { edgeStatus } from "./logic";
import type { ViewJson, ViewLayout } from "./types";

export const nodeTypes = { card: CardNode, frame: FrameNode, note: NoteNode };
export const edgeTypes = { routed: RoutedEdge };

export const FRAME = (id: string) => `frame:${id}`;

export interface FlowOpts {
  /** 选中（浮窗打开）的卡片 */
  selected?: string;
  /** 键盘聚焦的卡片 */
  focusId?: string;
  nameOf: (id: string) => string;
}

export function buildFlow(view: ViewJson | null, layout: ViewLayout | null, { selected = "", focusId = "", nameOf }: FlowOpts) {
  if (!view || !layout) return { nodes: [], edges: [], adjacency: new Map<string, Set<string>>() };
  const tier = view.id === "root" ? "lg" : "md";
  const nodes: (CardNodeT | FrameNodeT | NoteNodeT)[] = [];
  if (layout.frame && view.focus) {
    const f = layout.frame;
    nodes.push({ id: FRAME(view.id), type: "frame", position: { x: f.x, y: f.y }, width: f.width, height: f.height, data: { x: view.focus, name: view.name }, zIndex: 0, draggable: false, selectable: false, focusable: false });
  }
  // 外部方框和本视图之间的连接条数（收起时显示在卡片上的徽标）
  const extCount = new Map<string, number>();
  for (const e of view.externalEdges)
    for (const id of [e.source, e.target]) if (id !== view.id && !view.children.some((c) => c.id === id)) extCount.set(id, (extCount.get(id) ?? 0) + e.count);
  const marks = new Map<string, typeof view.focusLinks>();
  for (const f of view.focusLinks) {
    if (!marks.has(f.child)) marks.set(f.child, []);
    marks.get(f.child)!.push(f);
  }
  let i = 0;
  const card = (x: (typeof view.children)[number], role: "child" | "external" | "ancestor") => {
    const b = layout.nodes[x.id];
    if (!b) return;
    nodes.push({
      id: x.id,
      type: "card",
      position: { x: b.x, y: b.y },
      width: b.width,
      height: b.height,
      data: { x, role, tier, index: i++, marks: marks.get(x.id), selected: x.id === selected, focused: x.id === focusId, extLinks: role === "child" || layout.summaries?.[x.id] ? undefined : extCount.get(x.id) },
      zIndex: 2,
      draggable: false,
      selectable: false,
      ariaLabel: `${x.name}，${x.kindLabel}`,
    });
  };
  for (const x of view.externals.filter((e) => e.placement === "top")) card(x, "ancestor");
  for (const c of view.children) card(c, "child");
  for (const x of view.externals.filter((e) => e.placement !== "top")) card(x, "external");
  if (layout.externalTitle) {
    const t = layout.externalTitle;
    nodes.push({ id: "note:external", type: "note", position: { x: t.x, y: t.y }, width: t.width, height: t.height, data: { text: t.text }, zIndex: 1, draggable: false, selectable: false, focusable: false });
  }

  const adjacency = new Map<string, Set<string>>();
  const rel = (a: string, b: string) => (adjacency.get(a) ?? adjacency.set(a, new Set()).get(a)!).add(b);
  const edges: RoutedEdgeT[] = [];
  const ext = new Set(view.externalEdges.map((e) => e.id));
  for (const e of [...view.edges, ...view.externalEdges]) {
    const el = layout.edges[e.id];
    // 收起：和外部的连线默认不画，悬停相关卡片时画出；选中（浮窗打开）的卡片的外部连线一直画着
    const collapsed = !!layout.externalCollapsed && ext.has(e.id);
    if (!el || el.points.length < 2) continue;
    const s = e.source === view.id ? FRAME(view.id) : e.source;
    const t = e.target === view.id ? FRAME(view.id) : e.target;
    edges.push({
      id: e.id,
      type: "routed",
      source: s,
      target: t,
      zIndex: 1,
      selectable: false,
      focusable: false,
      data: { points: el.points, label: el.label, status: edgeStatus(e.links), rollup: e.rollup, count: e.count, direct: e.direct, back: e.back, ends: [nameOf(e.source), nameOf(e.target)], implicit: e.implicit, collapsed, pinned: collapsed && !!selected && (e.source === selected || e.target === selected) },
    });
    for (const [a, b] of [[s, t], [t, s]]) {
      rel(a, b);
      rel(a, e.id);
    }
    rel(e.id, s);
    rel(e.id, t);
  }
  // 汇总线：每个外部方框一条，常显；悬停这条线时画出它代表的具体连线。
  // 选中的卡片连着这个外部方框时，具体连线一直画着，汇总线让位淡出
  for (const [xid, sm] of Object.entries(layout.summaries ?? {})) {
    if (!layout.nodes[xid] || sm.points.length < 2) continue;
    const sid = `sum:${xid}`;
    const detail = view.externalEdges.filter((e) => e.source === xid || e.target === xid);
    edges.push({
      id: sid,
      type: "routed",
      source: FRAME(view.id),
      target: xid,
      zIndex: 0,
      selectable: false,
      focusable: false,
      data: { points: sm.points, label: sm.label, status: "v1", rollup: true, count: sm.count, direct: 0, summary: { name: nameOf(xid) }, yielded: !!selected && detail.some((e) => e.source === selected || e.target === selected) },
    });
    const related = new Set<string>([FRAME(view.id), xid]);
    for (const e of detail) {
      related.add(e.id);
      for (const k of [e.source, e.target]) related.add(k === view.id ? FRAME(view.id) : k);
    }
    adjacency.set(sid, related);
  }
  return { nodes, edges, adjacency };
}
