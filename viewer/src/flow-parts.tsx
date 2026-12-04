// React Flow 的自定义节点和连线：卡片、图框、关系网的圆点；按引擎给的路径点画的圆角连线
import { BaseEdge, EdgeLabelRenderer, Handle, type EdgeProps, type Node, type NodeProps, type Edge, Position } from "@xyflow/react";
import { memo } from "react";
import { useApp } from "./context";
import { Icon, KindIcon, StatusIcon } from "./icons";
import { useHoverState } from "./store";
import type { ExternalNode, FocusLink, L0 } from "./types";

/** 连线不靠 handle 定位（路径点由引擎算好），但 React Flow 需要 handle 才会渲染连线 */
const Handles = () => (
  <>
    <Handle type="target" position={Position.Top} className="h" isConnectable={false} />
    <Handle type="source" position={Position.Bottom} className="h" isConnectable={false} />
  </>
);

export type CardData = {
  x: L0 | ExternalNode;
  role: "child" | "external" | "ancestor";
  tier: "lg" | "md";
  index: number;
  marks?: FocusLink[];
  selected?: boolean;
  focused?: boolean;
  /** 外部 / 上级卡片：和本视图之间的连接条数（连线收起、又没有汇总线时显示成徽标） */
  extLinks?: number;
};
export type CardNodeT = Node<CardData, "card">;

export const CardNode = memo(function CardNode({ id, data }: NodeProps<CardNodeT>) {
  const app = useApp();
  const hover = useHoverState(id);
  const { x, role, tier, marks } = data;
  const enter = app.canEnter(x.id);
  const kids = tier === "lg" && role === "child" ? (app.index.childrenOf.get(x.id) ?? []).map(app.nameOf) : [];
  // 预览：子部件数和"›"是悬停触发区（data-peek），点"›"直接进入（data-peek-enter）
  const peek = enter && role !== "ancestor" ? x.id : undefined;
  const nKids = app.index.childrenOf.get(x.id)?.length ?? 0;
  return (
    <div
      className={`card tier-${tier} role-${role} st-${x.status || "none"} ${enter ? "has-view" : ""} ${hover} ${data.selected ? "selected" : ""} ${data.focused ? "kfocus" : ""}`}
      style={{ ["--i" as string]: data.index }}
      title={enter ? "单击看详情，双击进入" : undefined}
    >
      <Handles />
      <div className="card-head">
        <KindIcon kind={x.kind} label={x.kindLabel} />
        <span className="card-name">{x.name}</span>
        <StatusIcon status={x.status} label={app.statusLabel(x.status)} />
        {role === "ancestor" ? <Icon name="up" label="上级" className="role-ico" /> : role === "external" ? <Icon name="external" label="外部部件" className="role-ico" /> : null}
        {data.extLinks ? (
          <span className="ext-count" title={`和本视图之间有 ${data.extLinks} 条连接（悬停或点选卡片时画出连线）`}>
            <Icon name="links" />
            <b className="num">{data.extLinks}</b>
          </span>
        ) : null}
      </div>
      <div className="card-summary">{x.summary}</div>
      {role === "child" && (
        <div className="card-foot">
          {kids.length > 0 ? (
            <span className="kids" title={kids.join("、")} data-peek={peek}>
              <Icon name="children" />
              <span className="kids-names">{kids.join(" · ")}</span>
              <b className="num">{kids.length}</b>
            </span>
          ) : x.children ? (
            <span className="stat" title={`子部件 ${x.children}`} data-peek={peek}>
              <Icon name="children" />
              <b className="num">{x.children}</b>
            </span>
          ) : null}
          <span className="stat" title={`连接：子树内 ${x.internalLinks}，对外 ${x.externalLinks}`}>
            <Icon name="links" />
            <b className="num">{x.internalLinks + x.externalLinks}</b>
          </span>
          {enter && (
            <span className="enter-hit" data-peek={peek} data-peek-enter={x.id} title="进入（悬停看预览）">
              <Icon name="enter" label="进入" className="enter" />
            </span>
          )}
        </div>
      )}
      {role === "external" && peek && (
        <span className="peek-chip" data-peek={peek} data-peek-enter={x.id} title="进入这个分区（悬停看预览）">
          <Icon name="children" />
          <b className="num">{nKids}</b>
          <Icon name="enter" className="chev" />
        </span>
      )}
      {marks && marks.length > 0 && (
        <div className="focus-mark" title={marks.map((f) => `${app.nameOf(f.link.from)} ${f.link.text} ${app.nameOf(f.link.to)}`).join("\n")}>
          <Icon name={marks.some((f) => f.direction === "to-focus") ? "up" : "in"} />
          <b className="num">{marks.length}</b>
        </div>
      )}
    </div>
  );
});

export type NoteData = { text: string };
export type NoteNodeT = Node<NoteData, "note">;

/** 画布上的小标题（不可交互），例如外部方框那一列上方的"相关的其他分区" */
export const NoteNode = memo(function NoteNode({ data }: NodeProps<NoteNodeT>) {
  return (
    <div className="canvas-note">
      <Handles />
      {data.text}
    </div>
  );
});

export type FrameData = { x: L0; name: string };
export type FrameNodeT = Node<FrameData, "frame">;

export const FrameNode = memo(function FrameNode({ id, data }: NodeProps<FrameNodeT>) {
  const app = useApp();
  const hover = useHoverState(id);
  return (
    <div className={`frame st-${data.x.status || "none"} ${hover}`}>
      <Handles />
      <div className="frame-title" data-frame-title>
        <KindIcon kind={data.x.kind} label={data.x.kindLabel} />
        <span className="frame-name">{data.name}</span>
        <StatusIcon status={data.x.status} label={app.statusLabel(data.x.status)} />
      </div>
    </div>
  );
});

// ---------- 连线 ----------
export type RoutedData = {
  points: { x: number; y: number }[];
  label?: { text: string; full?: string; x: number; y: number; width: number; height: number };
  status: "v1" | "later" | "never";
  rollup: boolean;
  count: number;
  direct: number;
  /** 反方向的条数：大于 0 时两头都有箭头 */
  back?: number;
  /** 两端方框的名字，用于悬停提示 */
  ends?: [string, string];
  /** 由矩阵规则推出的隐含连接：淡的点线 */
  implicit?: boolean;
  /** 和外部的连线：默认不画，悬停相关卡片时画出 */
  collapsed?: boolean;
  /** 收起的连线连着选中的卡片：一直画着 */
  pinned?: boolean;
  /** 汇总线：图框到一个外部方框，常显、较淡、不带箭头；名字用于提示 */
  summary?: { name: string };
  /** 汇总线对应的具体连线正在画着（选中的卡片连着它）：汇总线让位淡出 */
  yielded?: boolean;
};
export type RoutedEdgeT = Edge<RoutedData, "routed">;

/** 折线拐角做成小圆角 */
export function roundedPath(pts: { x: number; y: number }[], r = 10): string {
  if (pts.length < 3) return pts.map((p, k) => `${k ? "L" : "M"}${p.x},${p.y}`).join(" ");
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let k = 1; k < pts.length - 1; k++) {
    const a = pts[k - 1];
    const b = pts[k];
    const c = pts[k + 1];
    const r1 = Math.min(r, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const p1 = { x: b.x - Math.sign(b.x - a.x) * r1, y: b.y - Math.sign(b.y - a.y) * r1 };
    const p2 = { x: b.x + Math.sign(c.x - b.x) * r1, y: b.y + Math.sign(c.y - b.y) * r1 };
    d += ` L${p1.x},${p1.y} Q${b.x},${b.y} ${p2.x},${p2.y}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${z.x},${z.y}`;
}

export const RoutedEdge = memo(function RoutedEdge({ id, data }: EdgeProps<RoutedEdgeT>) {
  const hover = useHoverState(id);
  if (!data) return null;
  const d = roundedPath(data.points);
  const lb = data.label;
  if (data.summary) {
    const tip = `和「${data.summary.name}」之间共 ${data.count} 条连接；悬停图框里的卡片或这条线，画出具体连线`;
    return (
      <>
        <g className={`pv-edge summary ${data.yielded ? "yielded" : ""} ${hover}`}>
          <title>{tip}</title>
          <BaseEdge id={id} path={d} interactionWidth={14} />
        </g>
        {lb && (
          <EdgeLabelRenderer>
            <div className={`edge-label summary nodrag nopan ${data.yielded ? "yielded" : ""} ${hover}`} style={{ transform: `translate(${lb.x}px, ${lb.y}px)`, width: lb.width, height: lb.height }} title={tip}>
              {lb.text}
            </div>
          </EdgeLabelRenderer>
        )}
      </>
    );
  }
  const arrow = `url(#pv-arrow-${hover === "hl" ? "hl" : data.status})`;
  const tip = data.ends ? `${data.ends[0]} ${data.back ? "↔" : "→"} ${data.ends[1]}：${data.count} 条连接${data.rollup ? `（直接 ${data.direct} 条）` : ""}，点击查看` : undefined;
  return (
    <>
      <g className={`pv-edge st-${data.status} ${data.implicit ? "implicit" : data.rollup ? "rollup" : "direct"} ${data.collapsed ? "collapsed" : ""} ${data.pinned ? "pinned" : ""} ${hover}`}>
        {tip && <title>{tip}</title>}
        <BaseEdge id={id} path={d} markerEnd={arrow} markerStart={data.back ? arrow : undefined} interactionWidth={16} style={data.implicit ? undefined : { strokeWidth: edgeWidth(data.count) }} />
        {hover === "hl" && <path d={d} className="edge-flow" />}
      </g>
      {lb && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label nodrag nopan st-${data.status} ${data.implicit ? "implicit" : ""} ${data.collapsed ? "collapsed" : ""} ${data.pinned ? "pinned" : ""} ${hover}`}
            style={{ transform: `translate(${lb.x}px, ${lb.y}px)`, width: lb.width, height: lb.height }}
            data-edge={id}
            title={[
              data.implicit ? "由表格（矩阵规则）推出：这张表的行或列取自这里" : data.rollup ? `共 ${data.count} 条，其中直接 ${data.direct} 条` : "",
              lb.full ?? "",
            ]
              .filter(Boolean)
              .join("\n") || undefined}
          >
            {lb.text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

/** 线宽随背后的连接条数变粗（隐含连接的点线不加粗，保持"更淡"）（对数增长，1 条 1.4px，8 条以上封顶 4.4px）：没有文字的汇总线靠它看出轻重 */
export function edgeWidth(count: number): number {
  return Math.round((1.4 + Math.min(3, Math.log2(Math.max(1, count)))) * 10) / 10;
}

/** 箭头：整页一份。大小按画布像素固定（不随线宽放大：粗的汇总线两头不会是大箭头） */
export const ArrowDefs = () => (
  <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
    <defs>
      {["v1", "later", "never", "hl", "graph"].map((st) => (
        <marker key={st} id={`pv-arrow-${st}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth={st === "graph" ? 7 : 12} markerHeight={st === "graph" ? 7 : 12} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
          <path d={st === "graph" ? "M1,1.2 L8.6,5 L1,8.8" : "M0.5,1.2 L9.5,5 L0.5,8.8 L2.6,5 z"} className={`arrow st-${st}`} />
        </marker>
      ))}
    </defs>
  </svg>
);

// ---------- 关系网（Graph） ----------
export type DotData = { x: L0; r: number; depth: number; outside: boolean };
export type DotNodeT = Node<DotData, "dot">;

export const DotNode = memo(function DotNode({ id, data }: NodeProps<DotNodeT>) {
  const hover = useHoverState(id);
  const { x, r } = data;
  return (
    <div className={`dot kind-${x.kind} st-${x.status || "none"} ${data.outside ? "outside" : ""} ${hover}`} style={{ width: r * 2, height: r * 2 }}>
      <Handle type="target" position={Position.Top} className="h center" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="h center" isConnectable={false} />
      <span className="dot-label" style={{ left: r * 2 + 6 }}>
        {x.name}
      </span>
    </div>
  );
});

export type GraphEdgeData = { kind: "link" | "tree"; status: "v1" | "later" | "never"; text: string; sr: number; tr: number };
export type GraphEdgeT = Edge<GraphEdgeData, "graph">;

export const GraphEdge = memo(function GraphEdge({ id, data, sourceX, sourceY, targetX, targetY }: EdgeProps<GraphEdgeT>) {
  const hover = useHoverState(id);
  // handle 在圆心：线从圆周出发，留出箭头位置
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const r1 = (data?.sr ?? 8) + 1;
  const r2 = (data?.tr ?? 8) + 3;
  const d = `M${sourceX + ux * r1},${sourceY + uy * r1} L${targetX - ux * r2},${targetY - uy * r2}`;
  const tree = data?.kind === "tree";
  return (
    <g className={`pv-gedge ${tree ? "tree" : "link"} st-${data?.status ?? "v1"} ${hover}`}>
      <BaseEdge id={id} path={d} markerEnd={tree ? undefined : `url(#pv-arrow-${hover === "hl" ? "hl" : "graph"})`} interactionWidth={tree ? 0 : 10} />
      {hover === "hl" && !tree && data?.text && (
        <text x={(sourceX + targetX) / 2} y={(sourceY + targetY) / 2 - 6} className="gedge-text" textAnchor="middle">
          {data.text}
        </text>
      )}
    </g>
  );
});
