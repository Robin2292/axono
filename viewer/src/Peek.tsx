// 预览：悬停有子部件的卡片的"子部件数"或"›"时，弹出这个部件的完整子视图（真实的卡片、连线和文字，和进入后看到的一样），
// 可以滚动平移、捏合缩放；右上角"打开"或双击里面的卡片直接进入
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./context";
import { loadView } from "./data";
import { buildFlow, edgeTypes, nodeTypes } from "./flow-build";
import { Icon, KindIcon } from "./icons";
import { layoutFor, peekPlacement, pickDirection, type Anchor } from "./logic";
import type { ViewJson } from "./types";

export type { Anchor };

/** 预览框的大小：屏幕的一半左右，封顶 760 × 500 */
export function peekSize(vw: number, vh: number): { w: number; h: number } {
  return { w: Math.round(Math.min(760, Math.max(320, vw * 0.52))), h: Math.round(Math.min(500, Math.max(240, vh * 0.56))) };
}

const PREFIX = "peek:";

/** 预览里总是放下整张图（结构图的适配有"可读的最小缩放"，图大时只显示一部分；预览要先看到全貌） */
function fitWhole(L: { width: number; height: number }, w: number, h: number) {
  const pad = 16;
  const zoom = Math.min(1.2, (w - 2 * pad) / L.width, (h - 2 * pad) / L.height);
  return { zoom, x: (w - L.width * zoom) / 2, y: (h - L.height * zoom) / 2 };
}

function MiniDiagram({ view, w, h, onEnter }: { view: ViewJson; w: number; h: number; onEnter: (id: string) => void }) {
  const app = useApp();
  const layout = useMemo(() => layoutFor(view, pickDirection(view, w, h)), [view, w, h]);
  // id 加前缀：预览和主图的悬停高亮是同一个全局状态，同名的卡片和线不能跟着主图一起亮
  const { nodes, edges } = useMemo(() => {
    const f = buildFlow(view, layout, { nameOf: app.nameOf });
    return {
      nodes: f.nodes.map((n) => ({ ...n, id: PREFIX + n.id })),
      edges: f.edges.map((e) => ({ ...e, id: PREFIX + e.id, source: PREFIX + e.source, target: PREFIX + e.target })),
    };
  }, [view, layout, app]);
  return (
    <ReactFlowProvider>
      <div className="flow diagram peek-flow" style={{ width: w, height: h }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          defaultViewport={fitWhole(layout, w, h)}
          minZoom={0.1}
          maxZoom={2}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          zoomOnDoubleClick={false}
          proOptions={{ hideAttribution: true }}
          onNodeDoubleClick={(_, n) => {
            const raw = n.id.slice(PREFIX.length);
            const id = raw.startsWith("frame:") ? raw.slice(6) : raw;
            if (id !== view.id && app.canEnter(id)) onEnter(id);
          }}
        />
      </div>
    </ReactFlowProvider>
  );
}

export function PeekPreview({ id, anchor, onOpen, onEnter, onPointerEnter, onPointerLeave }: { id: string; anchor: Anchor; onOpen: () => void; onEnter: (id: string) => void; onPointerEnter: () => void; onPointerLeave: () => void }) {
  const app = useApp();
  const [view, setView] = useState<ViewJson | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setView(null);
    setFailed(false);
    loadView(id)
      .then((v) => alive && setView(v))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id]);
  // 外框比画布多出标题栏和内边距
  const CHROME = { w: 16, h: 52 };
  const want = peekSize(window.innerWidth, window.innerHeight);
  const pos = useMemo(() => peekPlacement(anchor, { w: want.w + CHROME.w, h: want.h + CHROME.h }, window.innerWidth, window.innerHeight), [anchor, want.w, want.h]);
  const size = { w: pos.w - CHROME.w, h: pos.h - CHROME.h };
  const p = app.index.byId.get(id);
  const kids = app.index.childrenOf.get(id)?.length ?? 0;
  return (
    <div
      ref={ref}
      className={`peek side-${pos.side}`}
      role="dialog"
      aria-label={`${app.nameOf(id)} 的预览`}
      style={{ left: pos.left, top: pos.top, width: pos.w, height: pos.h }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="peek-head">
        {p && <KindIcon kind={p.kind} label={p.kindLabel} />}
        <span className="peek-name">{app.nameOf(id)}</span>
        <span className="peek-count">{kids} 个子部件</span>
        <button type="button" className="peek-open" onClick={onOpen} data-peek-open>
          打开
          <Icon name="enter" />
        </button>
      </div>
      <div className="peek-body" style={{ height: size.h }}>
        {view ? <MiniDiagram view={view} w={size.w} h={size.h} onEnter={onEnter} /> : <div className={`peek-skel ${failed ? "failed" : ""}`} style={{ height: size.h }}>{failed ? "预览加载失败" : ""}</div>}
      </div>
    </div>
  );
}
