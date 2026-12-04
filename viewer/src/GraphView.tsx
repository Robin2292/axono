// 关系网：当前视图整个子树里的部件和它们之间的具体连接（不汇总），力导向布局在 Worker 里算
import { ReactFlow, ReactFlowProvider, ViewportPortal, getViewportForBounds, useReactFlow, type Viewport } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./context";
import { ArrowDefs, DotNode, GraphEdge, type DotNodeT, type GraphEdgeT } from "./flow-parts";
import type { ForceIn, ForceOut } from "./force.worker";
import ForceWorker from "./force.worker?worker&inline";
import { navigate, setHover, subscribeFocusing, useHover, useRoute } from "./store";
import { ZoomControls } from "./ZoomControls";
import { buildGraph, type GraphModel } from "./logic";
import { useSize } from "./DiagramView";

const nodeTypes = { dot: DotNode };
/** 超过这个节点数算大图：关掉逐个元素的过渡，悬停时整层淡出、相关的线另画在覆盖层上 */
const BIG = 300;
const edgeTypes = { graph: GraphEdge };

// ---------- Worker 和结果缓存 ----------
let worker: Worker | null = null;
const positionsCache = new Map<string, ForceOut["positions"]>();
const waiting = new Map<string, (p: ForceOut["positions"]) => void>();
function layoutGraph(g: GraphModel): Promise<ForceOut["positions"]> {
  const hit = positionsCache.get(g.key);
  if (hit) return Promise.resolve(hit);
  if (!worker) {
    // 内联：很小，静态 file:// 打开时也能用
    worker = new ForceWorker();
    worker.onmessage = (ev: MessageEvent<ForceOut>) => {
      positionsCache.set(ev.data.key, ev.data.positions);
      console.debug(`[axono] graph layout ${ev.data.key}: ${ev.data.ms} ms`);
      waiting.get(ev.data.key)?.(ev.data.positions);
      waiting.delete(ev.data.key);
    };
  }
  return new Promise((resolve) => {
    waiting.set(g.key, resolve);
    const msg: ForceIn = { key: g.key, nodes: g.nodes.map(({ id, r, depth }) => ({ id, r, depth })), links: g.edges.map(({ source, target, kind }) => ({ source, target, kind })) };
    worker!.postMessage(msg);
  });
}

export function GraphView({ viewId }: { viewId: string }) {
  return (
    <ReactFlowProvider>
      <GraphInner viewId={viewId} />
    </ReactFlowProvider>
  );
}

function GraphInner({ viewId }: { viewId: string }) {
  const app = useApp();
  const route = useRoute();
  const rf = useReactFlow();
  const [wrapRef, size] = useSize();
  const [positions, setPositions] = useState<ForceOut["positions"] | null>(null);
  const [far, setFar] = useState(false);
  const clickTimer = useRef(0);
  const focusRef = useRef<HTMLDivElement>(null);
  // focusing 类挂在内层容器上：外层的 className 会随状态重写，会把它抹掉
  useEffect(() => subscribeFocusing(() => focusRef.current), []);

  const g = useMemo(() => buildGraph(app.index, viewId), [app.index, viewId]);
  useEffect(() => {
    let alive = true;
    setPositions(positionsCache.get(g.key) ?? null);
    void layoutGraph(g).then((p) => alive && setPositions(p));
    return () => {
      alive = false;
    };
  }, [g]);

  const top = route.pops[route.pops.length - 1];
  const selected = top?.kind === "part" ? top.id : "";
  const { nodes, edges, bounds } = useMemo(() => {
    if (!positions) return { nodes: [] as DotNodeT[], edges: [] as GraphEdgeT[], bounds: null };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const radius = new Map(g.nodes.map((n) => [n.id, n.r]));
    const nodes: DotNodeT[] = g.nodes.map((n) => {
      const p = positions[n.id] ?? { x: 0, y: 0 };
      minX = Math.min(minX, p.x - n.r);
      minY = Math.min(minY, p.y - n.r);
      maxX = Math.max(maxX, p.x + n.r + 90);
      maxY = Math.max(maxY, p.y + n.r);
      return {
        id: n.id,
        type: "dot",
        position: { x: p.x - n.r, y: p.y - n.r },
        width: n.r * 2,
        height: n.r * 2,
        data: { x: app.index.byId.get(n.id)!, r: n.r, depth: n.depth, outside: n.outside },
        className: n.id === selected ? "selected" : undefined,
        draggable: false,
        selectable: false,
        zIndex: 2,
      };
    });
    const edges: GraphEdgeT[] = g.edges.map((e) => ({
      id: e.id,
      type: "graph",
      source: e.source,
      target: e.target,
      zIndex: e.kind === "tree" ? 0 : 1,
      selectable: false,
      focusable: false,
      data: { kind: e.kind, status: e.status, text: e.text, sr: radius.get(e.source) ?? 8, tr: radius.get(e.target) ?? 8 },
    }));
    return { nodes, edges, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
  }, [positions, g, app.index, selected]);

  const fit = (duration = 0): Viewport | null => {
    if (!bounds || size.w === 0) return null;
    const vp = getViewportForBounds(bounds, size.w, size.h, 0.05, 1.8, 0.08);
    void rf.setViewport(vp, { duration });
    return vp;
  };
  useEffect(() => {
    const vp = fit(0);
    if (vp) setFar(vp.zoom < 0.55);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, size.w, size.h]);

  const openPart = (id: string) => {
    const t = route.pops[route.pops.length - 1];
    if (t?.kind === "part" && t.id === id) return;
    navigate({ pops: [...route.pops, { kind: "part", id, tab: "summary", open: [] }] });
  };

  return (
    <div ref={wrapRef} className={`flow graph ${far ? "far" : ""} ${positions ? "ready" : "computing"} ${g.nodes.length > BIG ? "big" : ""}`}>
      <ArrowDefs />
      {!positions && <div className="computing-hint" aria-live="polite" />}
      <div className="focus-scope" ref={focusRef}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={0.05}
        maxZoom={3}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        zoomOnDoubleClick={false}
        onlyRenderVisibleElements={nodes.length > 200}
        attributionPosition="bottom-left"
        onMove={(_, vp) => {
          const f = vp.zoom < 0.55;
          if (f !== far) setFar(f);
        }}
        onNodeClick={(_, n) => {
          clearTimeout(clickTimer.current);
          clickTimer.current = window.setTimeout(() => openPart(n.id), app.canEnter(n.id) ? 220 : 0);
        }}
        onNodeDoubleClick={(_, n) => {
          clearTimeout(clickTimer.current);
          if (app.canEnter(n.id) && n.id !== viewId) navigate({ view: n.id, pops: [] });
        }}
        onNodeMouseEnter={(_, n) => setHover({ id: n.id, related: g.adjacency.get(n.id) ?? new Set() })}
        onNodeMouseLeave={() => setHover(null)}
        onEdgeMouseEnter={(_, e) => setHover({ id: e.id, related: g.adjacency.get(e.id) ?? new Set() })}
        onEdgeMouseLeave={() => setHover(null)}
        onPaneClick={() => route.pops.length && navigate({ pops: [] })}
      >
        {g.nodes.length > BIG && positions && <HoverOverlay g={g} positions={positions} />}
      </ReactFlow>
      </div>
      <ZoomControls onFit={() => fit(300)} />
    </div>
  );
}

/** 大图的悬停：相关的线画在覆盖层上（只有这个小组件随悬停重渲染） */
function HoverOverlay({ g, positions }: { g: GraphModel; positions: ForceOut["positions"] }) {
  const h = useHover();
  if (!h) return null;
  const lines = g.edges.filter((e) => e.kind === "link" && (e.id === h.id || h.related.has(e.id)));
  if (!lines.length) return null;
  return (
    <ViewportPortal>
      <svg className="hover-overlay" style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }} width="1" height="1">
        {lines.map((e) => {
          const a = positions[e.source];
          const b = positions[e.target];
          if (!a || !b) return null;
          return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#pv-arrow-hl)" />;
        })}
      </svg>
    </ViewportPortal>
  );
}
