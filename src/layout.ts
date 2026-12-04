// 自动布局：ELK.js 分层布局（layered），本部件画成外框，子部件在框内，外部方框在框外
import ELKImport from "elkjs/lib/elk.bundled.js";
import type { ELK as ElkApi, ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api.js";
import { textWidth } from "./text.js";
import type { PartView, ViewEdge } from "./views.js";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EdgeLayout {
  /** 折线路径点，从起点到终点（绝对坐标） */
  points: { x: number; y: number }[];
  /** text：线上显示的文字（可能截短成"… +N"）；full：截短时的完整列表，查看器放进悬停提示 */
  label?: Box & { text: string; full?: string };
}

export interface ViewLayout {
  /** 布局算法和参数，方便查看器判断 */
  algorithm: string;
  direction: string;
  width: number;
  height: number;
  /** 本部件的外框；根视图没有 */
  frame?: Box;
  /** 子部件和外部方框（绝对坐标，左上角为原点） */
  nodes: Record<string, Box>;
  edges: Record<string, EdgeLayout>;
  /** 和外部的连线默认收起（只在悬停或选中相关卡片时画出）；为 true 时外部连线不参与排版 */
  externalCollapsed?: boolean;
  /**
   * 收起模式下，每个外部方框一条常显的汇总线（从图框边框到外部方框，线上标"×条数"）。
   * 键是外部方框的部件 id；悬停或选中时由查看器淡化，换成具体的外部连线
   */
  summaries?: Record<string, EdgeLayout & { count: number }>;
  /** 收起模式下外部方框那一列（行）上方的小标题"相关的其他分区"的位置 */
  externalTitle?: Box & { text: string };
}

export interface LayoutOptions {
  direction?: "RIGHT" | "DOWN";
  edgeRouting?: "ORTHOGONAL" | "POLYLINE" | "SPLINES";
  /** 连接类型 id → 显示文字，用于按类型汇总的线上文字 */
  typeLabels?: Record<string, string>;
  /**
   * 标签嵌在线上：标签不交给 ELK（ELK 会为标签单独插一层，层间距翻倍），布局后放在每条线最长那段的中点，
   * 由查看器画成盖在线上的小标签。默认 false：标签放在线旁边，由 ELK 留出位置
   */
  inlineLabels?: boolean;
  /** 浏览器里实测的尺寸（按 id）：覆盖估算值。方框键是部件 id，标签键是连线 id */
  measured?: { nodes?: Record<string, { width: number; height?: number }>; labels?: Record<string, { width: number; height?: number }> };
  /** 每条线在两端各占一个端口，由 ELK 沿方框的边分布（默认开）；多条线汇入同一方框时不会挤在一点 */
  ports?: boolean;
  /** 方框、标签、间距的尺寸；不写用默认值（按 13px 正文估算）。查看器按自己的字号传入 */
  sizes?: Partial<LayoutSizes>;
  /**
   * 子视图里和外部的连线默认收起：ELK 只排图框里的内容，外部方框排在图框旁边（上级在上方），
   * 外部连线用正交路径绕开卡片，查看器默认不画、悬停或选中时才画（根视图不受影响）
   */
  collapseExternal?: boolean;
}

export interface LayoutSizes {
  nodeMinWidth: number;
  nodeMaxWidth: number;
  nodeHeight: number;
  externalHeight: number;
  /** 名称每个宽度单位（textWidth，汉字算 2）的像素 */
  namePxPerUnit: number;
  /** 方框里除名称以外的固定宽度（内边距、图标） */
  nodeChrome: number;
  labelHeight: number;
  labelPxPerUnit: number;
  labelPadding: number;
  layerSpacing: number;
  nodeSpacing: number;
}

export const DEFAULT_SIZES: LayoutSizes = {
  nodeMinWidth: 180,
  nodeMaxWidth: 280,
  nodeHeight: 84,
  externalHeight: 60,
  namePxPerUnit: 8.5,
  nodeChrome: 48,
  labelHeight: 18,
  labelPxPerUnit: 6.8,
  labelPadding: 8,
  layerSpacing: 80,
  nodeSpacing: 40,
};

/** 方框宽度：名称 + 状态徽章 + 外部方框的"外部 / 上级"图标和连接数徽标都要放得下 */
function nodeWidth(S: LayoutSizes, name: string, hasStatus = false, hasTag = false): number {
  const w = textWidth(name) * S.namePxPerUnit + S.nodeChrome + (hasStatus ? 52 : 0) + (hasTag ? 76 : 0);
  return Math.round(Math.min(S.nodeMaxWidth, Math.max(S.nodeMinWidth, w)));
}

/** 线上最多列几种不同的文字 */
export const MAX_EDGE_LABELS = 2;

/**
 * 线上的文字：只写两端正好是这两个方框的直接连接（反方向的前面加"←"）（"驻守""拥有"）；来自子孙的汇总连接不写字，
 * 只用线的粗细表示条数，点开线才列出具体是哪些——"涉及 ×6 · 关联 ×3"这种计数看不出意思
 */
export function edgeLabelText(e: ViewEdge, typeLabel: (type: string) => string = (t) => t): string {
  return edgeLabel(e, typeLabel).text;
}

/** 标签文字过长时只留最主要的一项（按显示宽度，汉字算 2） */
const LABEL_MAX_UNITS = 26;

/** 两端正好是这条线两头方框的连接 */
export function directLinks(e: ViewEdge) {
  return e.links.filter((l) => (l.from === e.source && l.to === e.target) || (l.from === e.target && l.to === e.source));
}

/**
 * 线上的文字和完整列表：直接连接的文字按条数从多到少，最多显示 MAX_EDGE_LABELS 项，其余收进"+N"；
 * 两项连起来太长时只显示一项。full 只在截短时给出（每项一行）。没有直接连接时 text 为空，不画标签
 */
export function edgeLabel(e: ViewEdge, _typeLabel: (type: string) => string = (t) => t): { text: string; full?: string } {
  const ds = directLinks(e);
  if (ds.length === 0) return { text: "" };
  const real = ds.filter((l) => !l.implicit);
  if (real.length === 0) return { text: implicitLabelText(ds.map((l) => l.text)) };
  // 反方向（target → source）的连接在文字前加"←"：A → B 的线上"驻守 · ← 拥有"读作 A 驻守 B、B 拥有 A
  const counts = new Map<string, number>();
  for (const l of real) {
    const t = l.back ? `← ${l.text}` : l.text;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  const shown = [...counts].map(([text, count], k) => ({ text, count, k })).sort((a, b) => b.count - a.count || a.k - b.k).map((x) => (x.count > 1 ? `${x.text} ×${x.count}` : x.text));
  let n = Math.min(MAX_EDGE_LABELS, shown.length);
  if (n > 1 && textWidth(shown.slice(0, n).join(" · ")) > LABEL_MAX_UNITS) n = 1;
  if (n === shown.length) return { text: shown.join(" · ") };
  return { text: `${shown.slice(0, n).join(" · ")} +${shown.length - n}`, full: shown.join("\n") };
}

/** 隐含连接（"行：属性""列：天气"……）按"行 / 列"合并成"列：区域特征、天气"；超过 3 个写"等 N 个" */
export function implicitLabelText(texts: string[]): string {
  const groups = new Map<string, string[]>();
  for (const t of texts) {
    const i = t.indexOf("：");
    const [side, name] = i < 0 ? ["", t] : [t.slice(0, i), t.slice(i + 1)];
    const g = groups.get(side) ?? groups.set(side, []).get(side)!;
    if (!g.includes(name)) g.push(name);
  }
  return [...groups]
    .map(([side, names]) => `${side ? `${side}：` : ""}${names.length > 3 ? `${names.slice(0, 2).join("、")} 等 ${names.length} 个` : names.join("、")}`)
    .join(" · ");
}

// elkjs 是 CommonJS 包：运行时默认导入就是构造函数，但 NodeNext 下类型对不上，这里显式标注
const ELK = ELKImport as unknown as new () => ElkApi;
const elk = new ELK();

export async function layoutView(view: PartView, opts: LayoutOptions = {}): Promise<ViewLayout> {
  const S: LayoutSizes = { ...DEFAULT_SIZES, ...opts.sizes };
  const direction = opts.direction ?? "RIGHT";
  const routing = opts.edgeRouting ?? "ORTHOGONAL";
  const label = (e: ViewEdge) => {
    const { text, full } = edgeLabel(e, (t) => opts.typeLabels?.[t] ?? t);
    if (!text) return [];
    return [{ id: `${e.id}:label`, text, full, width: opts.measured?.labels?.[e.id]?.width ?? Math.round(textWidth(text) * S.labelPxPerUnit + S.labelPadding), height: opts.measured?.labels?.[e.id]?.height ?? S.labelHeight }];
  };
  const collapse = !!opts.collapseExternal && !!view.focus;
  const usePorts = opts.ports !== false;
  // 端口：每条线两端各一个，挂在对应方框上（端口位置由 ELK 决定，FREE）
  const portsOf = new Map<string, { id: string }[]>();
  const port = (node: string, id: string) => {
    if (!portsOf.has(node)) portsOf.set(node, []);
    portsOf.get(node)!.push({ id });
    return id;
  };
  const elkEdge = (e: ViewEdge): ElkExtendedEdge => ({
    id: e.id,
    sources: [usePorts ? port(nodeKey(e.source), `${e.id}:s`) : nodeKey(e.source)],
    targets: [usePorts ? port(nodeKey(e.target), `${e.id}:t`) : nodeKey(e.target)],
    labels: opts.inlineLabels ? [] : label(e),
  });
  const FRAME = "__frame__";
  const nodeKey = (id: string) => (id === view.id && view.focus ? FRAME : `n:${id}`);

  // §7.3：P 的祖先（"上级"）不交给 ELK，布局后放在图框上方，连线另外走
  const ancestorIds = new Set(view.externals.filter((x) => x.ancestor).map((x) => x.id));
  const toAncestor = (e: ViewEdge) => ancestorIds.has(e.source) || ancestorIds.has(e.target);
  const m = opts.measured?.nodes ?? {};
  const innerEdges = view.edges.map(elkEdge);
  // 收起时外部连线不交给 ELK（不为看不见的线留位置），外部方框布局后另外排
  const outerEdges = collapse ? [] : view.externalEdges.filter((e) => !toAncestor(e)).map(elkEdge);
  const withPorts = (n: ElkNode): ElkNode => {
    const ps = portsOf.get(n.id);
    return ps ? { ...n, ports: ps.map((q) => ({ ...q, width: 0, height: 0 })), layoutOptions: { ...n.layoutOptions, "elk.portConstraints": "FREE" } } : n;
  };
  const childNodes: ElkNode[] = view.children.map((c) =>
    withPorts({ id: `n:${c.id}`, width: m[c.id]?.width ?? nodeWidth(S, c.name, !!c.status), height: m[c.id]?.height ?? S.nodeHeight }),
  );
  const extNodes: ElkNode[] = view.externals
    .filter((x) => !x.ancestor)
    .map((x) => withPorts({ id: `n:${x.id}`, width: m[x.id]?.width ?? nodeWidth(S, x.name, !!x.status, true), height: m[x.id]?.height ?? S.externalHeight }));

  // 标签嵌在线上时，横排的层间距至少要放得下最宽的标签（竖排时标签在竖线段上，只占一行高）
  const maxLabelW = Math.max(0, ...[...view.edges, ...(collapse ? [] : view.externalEdges)].map((e) => label(e)[0]?.width ?? 0));
  const layerSpacing = opts.inlineLabels && direction === "RIGHT" ? Math.max(S.layerSpacing, maxLabelW + 24) : S.layerSpacing;
  const common = {
    "elk.algorithm": "layered",
    "elk.direction": direction,
    "elk.edgeRouting": routing,
    "elk.layered.spacing.nodeNodeBetweenLayers": String(layerSpacing),
    "elk.spacing.nodeNode": String(S.nodeSpacing),
    "elk.spacing.edgeLabel": "4",
    "elk.spacing.edgeNode": "20",
    "elk.edgeLabels.inline": "false",
    // 连线多时 NETWORK_SIMPLEX 很慢（上百条线要好几秒），换成 BRANDES_KOEPF
    "elk.layered.nodePlacement.strategy": view.edges.length + (collapse ? 0 : view.externalEdges.length) > 40 ? "BRANDES_KOEPF" : "NETWORK_SIMPLEX",
  };
  let graph: ElkNode;
  if (view.focus) {
    const frame: ElkNode = withPorts({
      id: FRAME,
      layoutOptions: { ...common, "elk.padding": "[top=48,left=24,bottom=24,right=24]" },
      // 没有子部件的规则部件（只有矩阵）给一个最小外框
      ...(childNodes.length === 0 ? { width: nodeWidth(S, view.name), height: S.nodeHeight } : {}),
      children: childNodes,
      edges: innerEdges,
    });
    graph = {
      id: "root",
      layoutOptions: {
        ...common,
        "elk.hierarchyHandling": "INCLUDE_CHILDREN",
        "elk.padding": "[top=16,left=16,bottom=16,right=16]",
        "elk.json.shapeCoords": "ROOT",
        "elk.json.edgeCoords": "ROOT",
      },
      children: collapse ? [frame] : [frame, ...extNodes],
      edges: outerEdges,
    };
  } else {
    graph = {
      id: "root",
      layoutOptions: {
        ...common,
        "elk.padding": "[top=16,left=16,bottom=16,right=16]",
        "elk.json.shapeCoords": "ROOT",
        "elk.json.edgeCoords": "ROOT",
      },
      children: childNodes,
      edges: innerEdges,
    };
  }

  const out = await elk.layout(graph);
  const result: ViewLayout = {
    algorithm: "elk.layered",
    direction,
    width: Math.round(out.width ?? 0),
    height: Math.round(out.height ?? 0),
    nodes: {},
    edges: {},
  };
  const box = (n: ElkNode): Box => ({ x: r(n.x), y: r(n.y), width: r(n.width), height: r(n.height) });
  const visit = (n: ElkNode) => {
    for (const c of n.children ?? []) {
      if (c.id === FRAME) result.frame = box(c);
      else result.nodes[c.id.slice(2)] = box(c);
      visit(c);
    }
    for (const e of n.edges ?? []) {
      const pts: { x: number; y: number }[] = [];
      for (const s of (e as ElkExtendedEdge).sections ?? []) {
        if (pts.length === 0) pts.push(pt(s.startPoint));
        for (const b of s.bendPoints ?? []) pts.push(pt(b));
        pts.push(pt(s.endPoint));
      }
      const el: EdgeLayout = { points: pts };
      const lb = e.labels?.[0];
      if (lb) {
        const full = label(view.edges.find((x) => x.id === e.id) ?? view.externalEdges.find((x) => x.id === e.id)!)[0]?.full;
        el.label = { text: lb.text ?? "", ...box(lb as ElkNode), ...(full ? { full } : {}) };
      }
      result.edges[e.id] = el;
    }
  };
  visit(out);
  if (collapse) {
    const sizeOf = (x: (typeof view.externals)[number]) => ({ width: m[x.id]?.width ?? nodeWidth(S, x.name, !!x.status, true), height: m[x.id]?.height ?? S.externalHeight });
    placeCollapsedExternals(view, result, direction, sizeOf, S);
    result.externalCollapsed = true;
  } else if (result.frame && ancestorIds.size > 0) placeAncestors(view, result, ancestorIds, label, S);
  // 嵌在线上的标签（连向上级的线也按同样规则放，覆盖手工走线时给的位置）；收起的外部连线也要放（悬停时显示）
  if (opts.inlineLabels || collapse) {
    // 避让：任何标签都不压卡片（含图框标题区、外部那一列的小标题）；先放常显的内部连线和汇总线，再放外部连线
    const cards: Box[] = Object.values(result.nodes).map((b) => grow(b, 6));
    if (result.frame) cards.push(grow(frameTitleBand(result.frame), 4));
    if (result.externalTitle) cards.push(grow(result.externalTitle, 4));
    const labels: Box[] = [];
    const placeInline = () => {
      for (const sm of Object.values(result.summaries ?? {})) {
        const text = `×${sm.count}`;
        const w = Math.round(textWidth(text) * S.labelPxPerUnit + S.labelPadding);
        const box = placeLabel(sm.points, w, S.labelHeight, cards, labels);
        sm.label = { text, ...box };
        labels.push(grow(box, 4));
      }
    };
    const ext = collapse ? view.externalEdges : [];
    const inline = opts.inlineLabels ? [...view.edges, ...(collapse ? [] : view.externalEdges)] : [];
    let summariesPlaced = false;
    for (const e of [...inline, ...ext]) {
      if (!summariesPlaced && !inline.includes(e)) {
        placeInline();
        summariesPlaced = true;
      }
      const el = result.edges[e.id];
      const lb = label(e)[0];
      if (el && el.points.length >= 2 && lb) {
        const box = placeLabel(el.points, lb.width, lb.height, cards, labels);
        el.label = { text: lb.text, ...box, ...(lb.full ? { full: lb.full } : {}) };
        labels.push(grow(box, 4));
      }
    }
    if (!summariesPlaced) placeInline();
  }
  return result;
}

/** 图框标题所在的一条（标签不能盖住它） */
export function frameTitleBand(frame: Box): Box {
  return { x: frame.x, y: frame.y, width: frame.width, height: 44 };
}

const EXT_GAP = 72;

/**
 * 收起模式：上级排一行在图框上方，其余外部方框排在图框旁边（横排时在右侧、竖排时在下方，按连到的子部件位置排序，放不下就换列 / 换行），
 * 再给每条外部连线算一条绕开卡片的正交路径
 */
function placeCollapsedExternals(
  view: PartView,
  result: ViewLayout,
  direction: "RIGHT" | "DOWN",
  sizeOf: (x: PartView["externals"][number]) => { width: number; height: number },
  S: LayoutSizes,
) {
  const frame = result.frame!;
  const ancestors = view.breadcrumb.map((b) => view.externals.find((x) => x.id === b.id && x.ancestor)).filter((x) => !!x);
  if (ancestors.length > 0) {
    const dy = Math.max(...ancestors.map((a) => sizeOf(a).height)) + ANC_GAP * 1.5;
    frame.y = r(frame.y + dy);
    for (const b of Object.values(result.nodes)) b.y = r(b.y + dy);
    for (const e of Object.values(result.edges)) {
      for (const p of e.points) p.y = r(p.y + dy);
      if (e.label) e.label.y = r(e.label.y + dy);
    }
    let x = frame.x;
    for (const a of ancestors) {
      const s = sizeOf(a);
      result.nodes[a.id] = { x: r(x), y: PAD, width: s.width, height: s.height };
      x += s.width + ANC_GAP;
    }
  }
  // 外部方框：按连到的内侧一端的位置（横排看 y，竖排看 x）排序，线就短、少交叉
  const centerOf = (id: string) => {
    const b = id === view.id ? frame : result.nodes[id];
    return b ? (direction === "RIGHT" ? b.y + b.height / 2 : b.x + b.width / 2) : 0;
  };
  const side = view.externals.filter((x) => !x.ancestor);
  const bary = new Map<string, number>();
  for (const x of side) {
    const ends = view.externalEdges.filter((e) => e.source === x.id || e.target === x.id).map((e) => (e.source === x.id ? e.target : e.source));
    bary.set(x.id, ends.length ? ends.reduce((s, id) => s + centerOf(id), 0) / ends.length : 0);
  }
  side.sort((a, b) => bary.get(a.id)! - bary.get(b.id)!);
  const gap = S.nodeSpacing;
  const titleText = "相关的其他分区";
  const titleW = Math.round(textWidth(titleText) * 6.5 + 8);
  if (direction === "RIGHT") {
    // 一列放不下就换列：一列的高度上限是图框高度，但至少放得下 4 张（图框很矮时不要只放一两张就换列）
    const limit = Math.max(frame.height, 4 * S.externalHeight + 3 * gap);
    const cols: (typeof side)[] = [[]];
    let h = 0;
    for (const x of side) {
      const sh = sizeOf(x).height;
      if (cols[cols.length - 1].length > 0 && h + sh > limit) {
        cols.push([]);
        h = 0;
      }
      cols[cols.length - 1].push(x);
      h += sh + gap;
    }
    let cx = frame.x + frame.width + EXT_GAP;
    for (const col of cols) {
      const total = col.reduce((s, x) => s + sizeOf(x).height, 0) + gap * (col.length - 1);
      let y = Math.max(PAD, frame.y + (frame.height - total) / 2);
      const w = Math.max(0, ...col.map((x) => sizeOf(x).width));
      for (const x of col) {
        const s = sizeOf(x);
        result.nodes[x.id] = { x: r(cx), y: r(y), width: s.width, height: s.height };
        y += s.height + gap;
      }
      cx += w + EXT_GAP;
    }
    // 小标题放在第一列上方；放不下就把外部方框整体往下挪
    const first = cols[0].map((x) => result.nodes[x.id]).filter(Boolean);
    if (first.length) {
      const y0 = Math.min(...first.map((b) => b.y));
      const shift = Math.max(0, PAD + EXT_TITLE_H + EXT_TITLE_GAP - y0);
      if (shift) for (const x of side) result.nodes[x.id].y = r(result.nodes[x.id].y + shift);
      result.externalTitle = { text: titleText, x: first[0].x, y: r(y0 + shift - EXT_TITLE_H - EXT_TITLE_GAP), width: titleW, height: EXT_TITLE_H };
    }
  } else {
    const limit = Math.max(frame.width, 3 * S.nodeMaxWidth + 2 * gap);
    const rows: (typeof side)[] = [[]];
    let w = 0;
    for (const x of side) {
      const sw = sizeOf(x).width;
      if (rows[rows.length - 1].length > 0 && w + sw > limit) {
        rows.push([]);
        w = 0;
      }
      rows[rows.length - 1].push(x);
      w += sw + gap;
    }
    let y = frame.y + frame.height + EXT_GAP;
    for (const row of rows) {
      const total = row.reduce((s, x) => s + sizeOf(x).width, 0) + gap * (row.length - 1);
      let x = Math.max(PAD, frame.x + (frame.width - total) / 2);
      const h = Math.max(0, ...row.map((n) => sizeOf(n).height));
      for (const n of row) {
        const s = sizeOf(n);
        result.nodes[n.id] = { x: r(x), y: r(y), width: s.width, height: s.height };
        x += s.width + gap;
      }
      y += h + EXT_GAP;
    }
    // 小标题放在第一行上方、左对齐（汇总线落在卡片中点，宽度至少 nodeMinWidth，不会穿过它）
    const first = rows[0].map((n) => result.nodes[n.id]).filter(Boolean);
    if (first.length)
      result.externalTitle = { text: titleText, x: first[0].x, y: r(first[0].y - EXT_TITLE_H - EXT_TITLE_GAP), width: titleW, height: EXT_TITLE_H };
  }
  if (side.length === 0) delete result.externalTitle;
  // 画布大小：包住所有方框
  const all = [frame, ...Object.values(result.nodes), ...(result.externalTitle ? [result.externalTitle] : [])];
  result.width = Math.round(Math.max(...all.map((b) => b.x + b.width)) + PAD);
  result.height = Math.round(Math.max(...all.map((b) => b.y + b.height)) + PAD);
  // 外部连线：正交路径，绕开所有卡片（图框本身不是障碍）
  const cards = Object.entries(result.nodes);
  const bounds = { x: 0, y: 0, width: result.width, height: result.height };
  for (const e of view.externalEdges) {
    const boxOf = (id: string) => (id === view.id ? frame : result.nodes[id]);
    const a = boxOf(e.source);
    const b = boxOf(e.target);
    if (!a || !b) continue;
    const obstacles = cards.filter(([id]) => id !== e.source && id !== e.target).map(([, bx]) => bx);
    result.edges[e.id] = { points: routeOrtho(a, b, obstacles, bounds) };
  }
  // 汇总线：每个外部方框一条，从图框边框（离它最近的位置）连过去，绕开其他外部方框
  const counts = new Map<string, number>();
  for (const e of view.externalEdges)
    for (const id of [e.source, e.target]) if (id !== view.id && result.nodes[id] && !view.children.some((c) => c.id === id)) counts.set(id, (counts.get(id) ?? 0) + e.count);
  const outside = new Set(view.externals.map((x) => x.id));
  const summaries: NonNullable<ViewLayout["summaries"]> = {};
  for (const [id, count] of counts) {
    const b = result.nodes[id];
    const obstacles = [...cards.filter(([k]) => k !== id && outside.has(k)).map(([, bx]) => bx), ...(result.externalTitle ? [result.externalTitle] : [])];
    summaries[id] = { points: summaryRoute(frame, b, obstacles, bounds), count };
  }
  if (Object.keys(summaries).length) result.summaries = summaries;
}

const EXT_TITLE_H = 18;
const EXT_TITLE_GAP = 10;

/**
 * 汇总线的走法：从图框边框上离外部方框最近的一点出发（避开图框标题区），能直着连就直着连，
 * 否则用 routeOrtho 绕开其他外部方框
 */
export function summaryRoute(frame: Box, b: Box, obstacles: Box[], bounds: Box): Pt[] {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const right = frame.x + frame.width;
  const bottom = frame.y + frame.height;
  let start: Pt;
  let end: Pt;
  if (b.x >= right) {
    start = { x: right, y: clamp(cy, frame.y + 52, bottom - 16) };
    end = { x: b.x, y: cy };
  } else if (b.y >= bottom) {
    start = { x: clamp(cx, frame.x + 16, right - 16), y: bottom };
    end = { x: cx, y: b.y };
  } else if (b.y + b.height <= frame.y) {
    start = { x: clamp(cx, frame.x + 16, right - 16), y: frame.y };
    end = { x: cx, y: b.y + b.height };
  } else {
    start = { x: frame.x, y: clamp(cy, frame.y + 52, bottom - 16) };
    end = { x: b.x + b.width, y: cy };
  }
  const straight = start.x === end.x || start.y === end.y;
  const blocked = (p: Pt, q: Pt) =>
    obstacles.some((o) => Math.min(p.x, q.x) < o.x + o.width && Math.max(p.x, q.x) > o.x && Math.min(p.y, q.y) < o.y + o.height && Math.max(p.y, q.y) > o.y);
  if (straight && !blocked(start, end)) return [start, end];
  // 起点做成边框上的一个小方块，图框本身当障碍：路径只能从边框往外走
  const a = { x: start.x - 1, y: start.y - 1, width: 2, height: 2 };
  const pts = routeOrtho(a, b, [...obstacles, frame], bounds);
  // 路径从小方块的边中点出发（离边框 1px）：起点放回边框上，第一段方向不变
  pts[0] = start;
  return pts;
}

type Pt = { x: number; y: number };

/**
 * 正交连线：在障碍（卡片）边缘外侧的坐标线组成的网格上找最短路径（转弯有代价），
 * 从起点方框某条边的中点出发，到终点方框某条边的中点。找不到时退回两点直连
 */
export function routeOrtho(a: Box, b: Box, obstacles: Box[], bounds: Box, clearance = 14): Pt[] {
  const M = clearance;
  const solid = [...obstacles, a, b].map((o) => grow(o, M - 3));
  const xs = new Set<number>([bounds.x, bounds.x + bounds.width]);
  const ys = new Set<number>([bounds.y, bounds.y + bounds.height]);
  for (const o of [...obstacles, a, b]) {
    xs.add(o.x - M).add(o.x + o.width + M);
    ys.add(o.y - M).add(o.y + o.height + M);
  }
  // 四条边的中点和它向外 M 的落脚点；dir：0 上 1 右 2 下 3 左
  const stubs = (o: Box) => [
    { p: { x: o.x + o.width / 2, y: o.y }, s: { x: o.x + o.width / 2, y: o.y - M }, dir: 0 },
    { p: { x: o.x + o.width, y: o.y + o.height / 2 }, s: { x: o.x + o.width + M, y: o.y + o.height / 2 }, dir: 1 },
    { p: { x: o.x + o.width / 2, y: o.y + o.height }, s: { x: o.x + o.width / 2, y: o.y + o.height + M }, dir: 2 },
    { p: { x: o.x, y: o.y + o.height / 2 }, s: { x: o.x - M, y: o.y + o.height / 2 }, dir: 3 },
  ];
  const inside = (p: Pt) => solid.some((o) => p.x > o.x && p.x < o.x + o.width && p.y > o.y && p.y < o.y + o.height);
  const sa = stubs(a).filter((t) => !inside(t.s));
  const sb = stubs(b).filter((t) => !inside(t.s));
  for (const t of [...sa, ...sb]) {
    xs.add(t.s.x);
    ys.add(t.s.y);
  }
  const X = [...xs].sort((p, q) => p - q);
  const Y = [...ys].sort((p, q) => p - q);
  const W = X.length;
  const H = Y.length;
  const free = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = inside({ x: X[i], y: Y[j] }) ? 0 : 1;
  const segFree = (x1: number, y1: number, x2: number, y2: number) =>
    !solid.some((o) =>
      y1 === y2
        ? y1 > o.y && y1 < o.y + o.height && Math.min(x1, x2) < o.x + o.width && Math.max(x1, x2) > o.x
        : x1 > o.x && x1 < o.x + o.width && Math.min(y1, y2) < o.y + o.height && Math.max(y1, y2) > o.y,
    );
  const BEND = 40;
  const DX = [0, 1, 0, -1];
  const DY = [-1, 0, 1, 0];
  const key = (i: number, j: number, d: number) => (j * W + i) * 4 + d;
  const dist = new Float64Array(W * H * 4).fill(Infinity);
  const prev = new Int32Array(W * H * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, k: number) => {
    heap.push([c, k]);
    let n = heap.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (heap[p][0] <= heap[n][0]) break;
      [heap[p], heap[n]] = [heap[n], heap[p]];
      n = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1;
        const rr = l + 1;
        let m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
        if (m === n) break;
        [heap[m], heap[n]] = [heap[n], heap[m]];
        n = m;
      }
    }
    return top;
  };
  const xi = (x: number) => X.indexOf(x);
  const yi = (y: number) => Y.indexOf(y);
  for (const t of sa) {
    const k = key(xi(t.s.x), yi(t.s.y), t.dir);
    if (dist[k] > M) {
      dist[k] = M;
      push(M, k);
    }
  }
  // 终点：落脚点，进入方向和该边的朝外方向相反
  const goals = new Map<number, (typeof sb)[number]>();
  for (const t of sb) goals.set(key(xi(t.s.x), yi(t.s.y), (t.dir + 2) % 4), t);
  let found = -1;
  while (heap.length > 0) {
    const [c, k] = pop();
    if (c > dist[k]) continue;
    if (goals.has(k)) {
      found = k;
      break;
    }
    const d = k % 4;
    const cell = (k - d) / 4;
    const i = cell % W;
    const j = (cell - i) / W;
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue;
      const ni = i + DX[nd];
      const nj = j + DY[nd];
      if (ni < 0 || nj < 0 || ni >= W || nj >= H || !free[nj * W + ni]) continue;
      if (!segFree(X[i], Y[j], X[ni], Y[nj])) continue;
      const nk = key(ni, nj, nd);
      const nc = c + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (nd === d ? 0 : BEND);
      if (nc < dist[nk]) {
        dist[nk] = nc;
        prev[nk] = k;
        push(nc, nk);
      }
    }
  }
  if (found < 0) return [pt({ x: a.x + a.width / 2, y: a.y + a.height / 2 }), pt({ x: b.x + b.width / 2, y: b.y + b.height / 2 })];
  const path: Pt[] = [];
  let k = found;
  let first = found;
  while (k >= 0) {
    const cell = (k - (k % 4)) / 4;
    path.push({ x: X[cell % W], y: Y[(cell - (cell % W)) / W] });
    first = k;
    k = prev[k];
  }
  path.reverse();
  const startStub = sa.find((t) => key(xi(t.s.x), yi(t.s.y), t.dir) === first)!;
  const end = goals.get(found)!;
  const pts = [startStub.p, ...path, end.p];
  // 去掉共线的中间点
  const out: Pt[] = [];
  for (const p of pts) {
    if (out.length >= 2) {
      const q = out[out.length - 1];
      const o = out[out.length - 2];
      if ((o.x === q.x && q.x === p.x) || (o.y === q.y && q.y === p.y)) out.pop();
    }
    if (!out.length || out[out.length - 1].x !== p.x || out[out.length - 1].y !== p.y) out.push(p);
  }
  return out.map(pt);
}

const PAD = 16;
const ANC_GAP = 40;
const CHANNEL_STEP = 22;

/**
 * 把"上级"方框排成一行放在图框上方，把其余内容整体下移，
 * 再为连向上级的线手工走正交路径：从图框上边（P 自己）或子部件顶部出发，进入图框和上级之间的通道，再往上接到上级底边
 */
function placeAncestors(
  view: PartView,
  result: ViewLayout,
  ancestorIds: Set<string>,
  label: (e: ViewEdge) => { text: string; width: number; height: number }[],
  S: LayoutSizes = DEFAULT_SIZES,
) {
  const ancEdges = view.externalEdges.filter((e) => ancestorIds.has(e.source) || ancestorIds.has(e.target));
  const bandH = ANC_GAP + ancEdges.length * CHANNEL_STEP;
  const dy = S.externalHeight + bandH;
  // 整体下移
  const shift = (b: Box) => (b.y = r(b.y + dy));
  shift(result.frame!);
  for (const b of Object.values(result.nodes)) shift(b);
  for (const e of Object.values(result.edges)) {
    for (const p of e.points) p.y = r(p.y + dy);
    if (e.label) shift(e.label);
  }
  const frame = result.frame!;
  // 上级方框：按从顶层到近的顺序排一行，和图框左边对齐
  const order = view.breadcrumb.map((b) => b.id).filter((id) => ancestorIds.has(id));
  let x = frame.x;
  for (const id of order) {
    const ext = view.externals.find((e) => e.id === id)!;
    const w = nodeWidth(S, ext.name, !!ext.status, true);
    result.nodes[id] = { x: r(x), y: PAD, width: w, height: S.externalHeight };
    x += w + ANC_GAP;
  }
  result.width = Math.max(result.width, Math.round(x - ANC_GAP + PAD));
  result.height = Math.round(result.height + dy);

  const children = view.children.map((c) => ({ id: c.id, box: result.nodes[c.id] }));
  const blocked = (vx: number, y1: number, y2: number, self: string) =>
    children.some((c) => c.id !== self && vx > c.box.x - 4 && vx < c.box.x + c.box.width + 4 && c.box.y < y2 && c.box.y + c.box.height > y1);

  // 每个上级底边上的接入点均匀分布
  const perAnc = new Map<string, ViewEdge[]>();
  for (const e of ancEdges) {
    const a = ancestorIds.has(e.source) ? e.source : e.target;
    if (!perAnc.has(a)) perAnc.set(a, []);
    perAnc.get(a)!.push(e);
  }
  ancEdges.forEach((e, i) => {
    const ancId = ancestorIds.has(e.source) ? e.source : e.target;
    const inner = ancId === e.source ? e.target : e.source;
    const anc = result.nodes[ancId];
    const siblings = perAnc.get(ancId)!;
    const ax = r(anc.x + (anc.width * (siblings.indexOf(e) + 1)) / (siblings.length + 1));
    const chanY = r(anc.y + anc.height + ANC_GAP / 2 + i * CHANNEL_STEP);
    // 从内侧一端走到图框上边（经过的点，自下而上）
    const up: { x: number; y: number }[] = [];
    if (inner === view.id) {
      const fx = r(Math.min(Math.max(ax, frame.x + 12), frame.x + frame.width - 12));
      up.push({ x: fx, y: frame.y });
    } else {
      const b = result.nodes[inner];
      const cx = r(b.x + b.width / 2);
      if (!blocked(cx, frame.y, b.y, inner)) {
        up.push({ x: cx, y: b.y }, { x: cx, y: frame.y });
      } else {
        const cy = r(b.y + b.height / 2);
        const left = r(b.x - 12);
        const right = r(b.x + b.width + 12);
        const corridor = !blocked(left, frame.y, cy, inner) ? left : !blocked(right, frame.y, cy, inner) ? right : left;
        up.push({ x: corridor < b.x ? b.x : r(b.x + b.width), y: cy }, { x: corridor, y: cy }, { x: corridor, y: frame.y });
      }
    }
    const last = up[up.length - 1];
    const pts =
      last.x === ax
        ? [...up, { x: ax, y: anc.y + anc.height }]
        : [...up, { x: last.x, y: chanY }, { x: ax, y: chanY }, { x: ax, y: anc.y + anc.height }];
    // 去掉重复点
    const path = pts.filter((p, k) => k === 0 || p.x !== pts[k - 1].x || p.y !== pts[k - 1].y);
    const lb = label(e)[0];
    result.edges[e.id] = {
      // 方向和连接一致：内侧 → 上级时自下而上，上级 → 内侧时反过来
      points: e.target === ancId ? path : [...path].reverse(),
    };
    if (lb) {
      const lx = last.x === ax ? ax + 6 : Math.min(last.x, ax) + 6;
      const ly = last.x === ax ? (frame.y + anc.y + anc.height) / 2 - lb.height / 2 : chanY - lb.height - 2;
      result.edges[e.id].label = { text: lb.text, x: r(lx), y: r(ly), width: lb.width, height: lb.height };
    }
  });
}

const grow = (b: Box, d: number): Box => ({ x: b.x - d, y: b.y - d, width: b.width + 2 * d, height: b.height + 2 * d });
const hits = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * 标签放在线上：从最长的一段开始，依次试中点和两侧。
 * 先找既不压卡片、也不压别的标签的位置；没有就只要求不压卡片；再没有就贴着线放在旁边；
 * 卡片是硬约束，最后才退回到压卡片面积最小的位置
 */
export function placeLabel(points: Pt[], width: number, height: number, cards: Box[], labels: Box[]): Box {
  const segs = points.slice(1).map((b, k) => ({ a: points[k], b, len: Math.hypot(b.x - points[k].x, b.y - points[k].y) }));
  segs.sort((p, q) => q.len - p.len);
  const ts = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9, 0.05, 0.95];
  const at = (a: Pt, b: Pt, t: number, ox = 0, oy = 0): Box => ({ x: r(a.x + (b.x - a.x) * t - width / 2 + ox), y: r(a.y + (b.y - a.y) * t - height / 2 + oy), width, height });
  const onLine: Box[] = [];
  const beside: Box[] = [];
  for (const { a, b } of segs)
    for (const t of ts) {
      onLine.push(at(a, b, t));
      // 贴着线放在旁边：横线上下、竖线左右
      if (a.y === b.y) beside.push(at(a, b, t, 0, -(height / 2 + 4)), at(a, b, t, 0, height / 2 + 4));
      else beside.push(at(a, b, t, -(width / 2 + 4), 0), at(a, b, t, width / 2 + 4, 0));
    }
  const clearOfCards = (x: Box) => !cards.some((o) => hits(x, o));
  return (
    onLine.find((x) => clearOfCards(x) && !labels.some((o) => hits(x, o))) ??
    onLine.find(clearOfCards) ??
    beside.find((x) => clearOfCards(x) && !labels.some((o) => hits(x, o))) ??
    beside.find(clearOfCards) ??
    nearestFree(midLabel(points, width, height), cards, labels) ??
    [...onLine, ...beside].reduce((best, x) => (overlapArea(x, cards) < overlapArea(best, cards) ? x : best), midLabel(points, width, height))
  );
}

/** 线太短、放不下时：从线的中点向外一圈圈找最近的空位（不压卡片，尽量不压标签） */
function nearestFree(start: Box, cards: Box[], labels: Box[]): Box | undefined {
  let fallback: Box | undefined;
  for (let d = 8; d <= 480; d += 8)
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * 2 * Math.PI;
      const x = { ...start, x: r(start.x + Math.cos(ang) * d), y: r(start.y + Math.sin(ang) * d) };
      if (cards.some((o) => hits(x, o))) continue;
      if (!labels.some((o) => hits(x, o))) return x;
      fallback ??= x;
    }
  return fallback;
}

function overlapArea(x: Box, cards: Box[]): number {
  let s = 0;
  for (const o of cards) s += Math.max(0, Math.min(x.x + x.width, o.x + o.width) - Math.max(x.x, o.x)) * Math.max(0, Math.min(x.y + x.height, o.y + o.height) - Math.max(x.y, o.y));
  return s;
}

/** 最长那一段的中点，标签框居中放在那里 */
function midLabel(points: { x: number; y: number }[], width: number, height: number): Box {
  let best = 0;
  let len = -1;
  for (let k = 1; k < points.length; k++) {
    const d = Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
    if (d > len) {
      len = d;
      best = k;
    }
  }
  const a = points[best - 1];
  const b = points[best];
  return { x: r((a.x + b.x) / 2 - width / 2), y: r((a.y + b.y) / 2 - height / 2), width, height };
}

const r = (v: number | undefined) => Math.round((v ?? 0) * 10) / 10;
const pt = (p: { x: number; y: number }) => ({ x: r(p.x), y: r(p.y) });
