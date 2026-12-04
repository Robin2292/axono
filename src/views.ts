// 视图和连接汇总（规范 §7）
import { type L0, type LinkRef, l0, linkRef } from "./lod.js";
import { Model, ROOT } from "./model.js";
import type { Link, Part } from "./types.js";

export interface EdgeLabel {
  /** 显示文字：label 或类型的 label */
  text: string;
  type: string;
  count: number;
  /** 这些连接是 target → source 方向（和线的主方向相反） */
  back?: true;
}

/** 线背后的一条具体连接；back 表示它是 target → source 方向 */
export type EdgeLink = LinkRef & { back?: true };

/**
 * 视图里两个方框之间的一条线，背后可能是多条具体连接。
 * 同一对方框只有一条线（不分方向）：source → target 是条数多的方向，back 是反方向的条数
 */
export interface ViewEdge {
  id: string;
  source: string;
  target: string;
  /** 背后的具体连接条数（两个方向合计） */
  count: number;
  /** 其中 target → source 方向的条数；大于 0 时线的两头都有箭头 */
  back: number;
  /** 其中两端正好就是这两个方框的连接条数 */
  direct: number;
  /** 是否包含来自子孙的连接（需要点开才能看到具体是哪些） */
  rollup: boolean;
  labels: EdgeLabel[];
  links: EdgeLink[];
  /** 背后全是矩阵推出的隐含连接：查看器画成淡的点线 */
  implicit?: boolean;
}

export interface ExternalNode extends L0 {
  /** 是本部件的祖先（连向自己所属的上层部件）：查看器画成虚线"上级"框 */
  ancestor: boolean;
  /** 布局位置：上级在图框上方（top），其余在侧边（side） */
  placement: "top" | "side";
}

/** §7.4：本部件和自己的子孙之间的连接，画成"指向本部件"的标记 */
export interface FocusLink {
  /** 子孙所在的直接子部件 */
  child: string;
  direction: "to-focus" | "from-focus";
  link: LinkRef;
}

export interface MatrixCell {
  row: string;
  col: string;
  /** 第一条连接的 value；没有连接时为 undefined */
  value?: string;
  links: LinkRef[];
}

export interface MatrixData {
  rule: string;
  rows: { id: string; name: string }[];
  cols: { id: string; name: string }[];
  rowsEnum: string;
  colsEnum: string;
  linkType: string;
  values?: string[];
  /** 空白格的含义（matrix.blank） */
  blank?: string;
  cells: MatrixCell[];
}

export interface PartView {
  /** 部件 id；根视图为 `root` */
  id: string;
  name: string;
  /** 根视图没有 */
  focus?: L0;
  breadcrumb: { id: string; name: string }[];
  children: L0[];
  /** §7.1：直接子部件之间的直接连接（含自连接） */
  internal: LinkRef[];
  /** §7.1 + §7.2：子部件之间的线，同一对只有一条（A ≠ B，不分方向） */
  edges: ViewEdge[];
  /** §7.3：外部方框 */
  externals: ExternalNode[];
  /** §7.3：子树内 ↔ 子树外的线；内侧一端是子部件，或者本部件自己（id = 本部件 id） */
  externalEdges: ViewEdge[];
  /** 本部件和子孙之间的连接（画成"指向本部件"的标记） */
  focusLinks: FocusLink[];
  /** 两端都在同一个子部件子树内、只在更深的视图里显示的连接条数 */
  hiddenInChildren: number;
  /** §7.5：规则部件的矩阵 */
  matrix?: MatrixData;
}

type Bucket = { a: string; b: string; ab: number; firstAB: boolean; links: Link[]; fromA: boolean[]; direct: number };

function addTo(map: Map<string, Bucket>, source: string, target: string, l: Link, direct: boolean) {
  // §7.2：同一对方框只有一条线，两个方向合在一起
  const [a, b] = source < target ? [source, target] : [target, source];
  const k = JSON.stringify([a, b]);
  let x = map.get(k);
  if (!x) map.set(k, (x = { a, b, ab: 0, firstAB: source === a, links: [], fromA: [], direct: 0 }));
  x.links.push(l);
  x.fromA.push(source === a);
  if (source === a) x.ab++;
  if (direct) x.direct++;
}

function toEdges(model: Model, map: Map<string, Bucket>, prefix: string): ViewEdge[] {
  return [...map.values()].map((x) => {
    // 方向取条数多的一边；一样多时取先出现的连接的方向
    const ba = x.links.length - x.ab;
    const forward = x.ab > ba || (x.ab === ba && x.firstAB);
    const [source, target] = forward ? [x.a, x.b] : [x.b, x.a];
    /** 这条连接是不是 target → source 方向 */
    const isBack = (k: number) => x.fromA[k] !== forward;
    const labels = new Map<string, EdgeLabel>();
    x.links.forEach((l, k) => {
      const text = model.linkText(l);
      const back = isBack(k);
      const key = JSON.stringify([l.type, text, back]);
      const e = labels.get(key);
      if (e) e.count++;
      else labels.set(key, { text, type: l.type, count: 1, ...(back ? { back: true as const } : {}) });
    });
    const implicit = x.links.every((l) => l.implicit);
    return {
      id: `${prefix}:${source}->${target}`,
      source,
      target,
      count: x.links.length,
      back: forward ? ba : x.ab,
      direct: x.direct,
      rollup: x.direct < x.links.length,
      labels: [...labels.values()],
      links: x.links.map((l, k): EdgeLink => (isBack(k) ? { ...linkRef(model, l), back: true } : linkRef(model, l))),
      ...(implicit ? { implicit: true } : {}),
    };
  });
}

/** 计算部件 P 的视图；P 为 ROOT 时是根视图 */
export function computeView(model: Model, p: string): PartView {
  const part = p === ROOT ? undefined : model.parts.get(p);
  if (p !== ROOT && !part) throw new Error(`部件「${p}」不存在`);
  const children = model.childrenOf(p);
  const internal: Link[] = [];
  const edgeMap = new Map<string, Bucket>();
  const extMap = new Map<string, Bucket>();
  const externals = new Map<string, boolean>();
  const focusLinks: FocusLink[] = [];
  let hidden = 0;
  const pAncestors = p === ROOT ? [] : model.ancestors(p);
  const pAncestorSet = new Set(pAncestors);

  /** 子树外部件 t 的代表：对方在 P 同级或更上层的祖先；t 是 P 的祖先时就是 t 自己 */
  const outsideRep = (t: string): string => {
    if (pAncestorSet.has(t)) return t;
    // 最低的、包含 t 的 P 的祖先（没有就是 ROOT），取它下面包含 t 的那个子部件
    let lca = ROOT;
    for (const a of pAncestors) if (model.inSubtree(t, a)) lca = a;
    return model.childContaining(t, lca)!;
  };

  for (const l of model.links) {
    // §7.5：自连接不画线也不画自环，只在 L1 的"自身关系"里列出
    if (l.from === l.to) continue;
    const sIn = model.inSubtree(l.from, p);
    const tIn = model.inSubtree(l.to, p);
    if (!sIn && !tIn) continue;
    // 内侧一端的代表：所在的直接子部件；就是 P 自己时为 P
    const cs = sIn ? (l.from === p ? p : model.childContaining(l.from, p)!) : undefined;
    const ct = tIn ? (l.to === p ? p : model.childContaining(l.to, p)!) : undefined;

    if (sIn && tIn) {
      if (cs === p) focusLinks.push({ child: ct!, direction: "from-focus", link: linkRef(model, l) });
      else if (ct === p) focusLinks.push({ child: cs!, direction: "to-focus", link: linkRef(model, l) });
      else if (cs === ct) {
        // §7.4：两端都在同一个子部件的子树里，只在更深的视图里显示
        hidden++;
      } else {
        const direct = l.from === cs && l.to === ct;
        if (direct) internal.push(l);
        addTo(edgeMap, cs!, ct!, l, direct);
      }
    } else if (sIn) {
      const x = outsideRep(l.to);
      externals.set(x, pAncestorSet.has(x));
      addTo(extMap, cs!, x, l, l.from === cs && l.to === x);
    } else {
      const x = outsideRep(l.from);
      externals.set(x, pAncestorSet.has(x));
      addTo(extMap, x, ct!, l, l.from === x && l.to === ct);
    }
  }

  const view: PartView = {
    id: p,
    name: model.displayName(p),
    breadcrumb: pAncestors.map((id) => ({ id, name: model.displayName(id) })),
    children: children.map((c) => l0(model, c)),
    internal: internal.map((l) => linkRef(model, l)),
    edges: toEdges(model, edgeMap, "e"),
    externals: [...externals.entries()]
      .map(([id, ancestor]) => ({ ...l0(model, model.parts.get(id)!), ancestor, placement: ancestor ? ("top" as const) : ("side" as const) }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    externalEdges: toEdges(model, extMap, "x"),
    focusLinks,
    hiddenInChildren: hidden,
  };
  if (part) {
    view.focus = l0(model, part);
    const m = matrixData(model, part);
    if (m) view.matrix = m;
  }
  return view;
}

/** §7.5：规则部件的矩阵数据；行、列是两个 enum 的直接子部件，每格是行 → 列的 link_type 连接 */
export function matrixData(model: Model, rule: Part): MatrixData | undefined {
  const m = rule.matrix;
  if (!m || !model.parts.has(m.rows) || !model.parts.has(m.cols)) return undefined;
  const rows = model.childrenOf(m.rows).map((p) => ({ id: p.id, name: p.name ?? p.id }));
  const cols = model.childrenOf(m.cols).map((p) => ({ id: p.id, name: p.name ?? p.id }));
  const lt = model.project.config.link_types.find((t) => t.id === m.link_type);
  const cells: MatrixCell[] = [];
  for (const r of rows)
    for (const c of cols) {
      const links = model.links.filter((l) => l.from === r.id && l.to === c.id && l.type === m.link_type);
      const cell: MatrixCell = { row: r.id, col: c.id, links: links.map((l) => linkRef(model, l)) };
      const v = links.find((l) => l.value !== undefined)?.value;
      if (v !== undefined) cell.value = v;
      cells.push(cell);
    }
  const out: MatrixData = {
    rule: rule.id,
    rows,
    cols,
    rowsEnum: m.rows,
    colsEnum: m.cols,
    linkType: m.link_type,
    cells,
  };
  if (lt?.values) out.values = lt.values;
  if (m.blank !== undefined) out.blank = m.blank;
  return out;
}

/** 需要生成视图的部件：根、有子部件的部件、带矩阵的规则部件 */
export function viewIds(model: Model): string[] {
  const ids = [ROOT];
  for (const p of model.parts.values())
    if (model.childrenOf(p.id).length > 0 || (p.matrix && matrixData(model, p))) ids.push(p.id);
  return ids;
}
