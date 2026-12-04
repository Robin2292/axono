// 结构图：一个部件的视图（子部件、外部、上级、汇总连线）。坐标全部来自引擎的布局，浏览器里不再排版
import { ReactFlow, ReactFlowProvider, useReactFlow, type Viewport } from "@xyflow/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./context";
import { loadView, prefetchPart, prefetchView } from "./data";
import { MATRIX_TYPE_LABEL } from "../../src/model";
import { measuredLayout } from "./measure";
import { edgeStatus, fitViewport as fitFor, layoutFor, nearestInDirection, needsRedecide, pickDirection, revealViewport, type Dir, type LayoutDir } from "./logic";
import { ArrowDefs, CardNode, FrameNode, NoteNode, RoutedEdge, type CardNodeT, type FrameNodeT, type NoteNodeT, type RoutedEdgeT } from "./flow-parts";
import { navigate, setHover, subscribeFocusing, useRoute } from "./store";
import type { ViewJson, ViewLayout } from "./types";
import { ZoomControls } from "./ZoomControls";
import { PeekPreview, type Anchor } from "./Peek";

const nodeTypes = { card: CardNode, frame: FrameNode, note: NoteNode };
const edgeTypes = { routed: RoutedEdge };
const FRAME = (id: string) => `frame:${id}`;

/** 观察元素尺寸。用回调 ref + 状态：元素出现时才开始观察，不依赖 effect 和 ref 赋值的先后 */
export function useSize(): [(el: HTMLDivElement | null) => void, { w: number; h: number }, HTMLDivElement | null] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size, el];
}

export function DiagramView({ viewId }: { viewId: string }) {
  return (
    <ReactFlowProvider>
      <DiagramInner viewId={viewId} />
    </ReactFlowProvider>
  );
}

interface Shown {
  id: string;
  layout: ViewLayout;
  focus?: string;
}

function DiagramInner({ viewId }: { viewId: string }) {
  const app = useApp();
  const route = useRoute();
  const rf = useReactFlow();
  const [wrapRef, size, wrapEl] = useSize();
  const [loadedView, setView] = useState<ViewJson | null>(null);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"" | "entering" | "leaving" | "relayout">("");
  const shown = useRef<Shown | null>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  // focusing 类挂在内层容器上：外层的 className 会随状态重写，会把它抹掉
  useEffect(() => subscribeFocusing(() => focusRef.current), []);
  const clickTimer = useRef(0);

  useEffect(() => {
    let alive = true;
    setError("");
    loadView(viewId)
      .then((v) => alive && setView(v))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [viewId, app.index.version]);

  // 实测布局：最多等 250 ms，超时先用引擎坐标，到了再替换
  const measured = useMeasured(loadedView, app);
  // 布局方向只在进入视图时决定一次；之后只有尺寸大幅变化（横竖翻转、桌面 ↔ 手机宽度）才重新决定。
  // 打开浮窗不改变画布尺寸（浮窗盖在画布上），所以不会重排
  const decided = useRef<{ id: string; dir: LayoutDir; w: number; h: number } | null>(null);
  const freshLayout = useMemo(() => {
    if (!loadedView || loadedView.id !== viewId || size.w === 0 || !measured.ready) return null;
    const v = measured.view ?? loadedView;
    const d = decided.current;
    if (!d || d.id !== v.id || needsRedecide(d, size)) decided.current = { id: v.id, dir: pickDirection(v, size.w, size.h), w: size.w, h: size.h };
    return layoutFor(v, decided.current!.dir);
  }, [loadedView, viewId, size, measured]);
  // 新视图（数据 + 布局）准备好之前，继续显示上一屏：不卸载画布，视口和过渡的起点才对
  const last = useRef<{ view: ViewJson; layout: ViewLayout } | null>(null);
  if (freshLayout && loadedView) last.current = last.current?.layout === freshLayout ? last.current : { view: loadedView, layout: freshLayout };
  const view = last.current?.view ?? null;
  const layout = last.current?.layout ?? null;
  const top = route.pops[route.pops.length - 1];
  const selected = top?.kind === "part" ? top.id : "";
  // 键盘焦点：方向键在卡片间移动
  const [focusId, setFocusId] = useState("");
  useEffect(() => setFocusId(""), [viewId]);

  // ---------- 节点和连线（只在视图、布局、选中变化时重建） ----------
  const { nodes, edges, adjacency } = useMemo(() => {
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
        data: { points: el.points, label: el.label, status: edgeStatus(e.links), rollup: e.rollup, count: e.count, direct: e.direct, back: e.back, ends: [app.nameOf(e.source), app.nameOf(e.target)], implicit: e.implicit, collapsed, pinned: collapsed && !!selected && (e.source === selected || e.target === selected) },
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
        data: { points: sm.points, label: sm.label, status: "v1", rollup: true, count: sm.count, direct: 0, summary: { name: app.nameOf(xid) }, yielded: !!selected && detail.some((e) => e.source === selected || e.target === selected) },
      });
      const related = new Set<string>([FRAME(view.id), xid]);
      for (const e of detail) {
        related.add(e.id);
        for (const k of [e.source, e.target]) related.add(k === view.id ? FRAME(view.id) : k);
      }
      adjacency.set(sid, related);
    }
    return { nodes, edges, adjacency };
  }, [view, layout, selected, focusId, app]);

  // ---------- 视口：适配全图；换视图时做推拉过渡 ----------
  const fitViewport = useCallback(
    (L: ViewLayout): Viewport => fitFor(L, size.w, size.h, Object.keys(L.nodes).length),
    [size.w, size.h],
  );

  useEffect(() => {
    if (!layout || !view || size.w === 0) return;
    const prev = shown.current;
    const target = fitViewport(layout);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sameView = prev?.id === view.id;
    shown.current = { id: view.id, layout, focus: view.focus?.id };
    if (sameView && prev.layout === layout) {
      // 同一张图、只是尺寸变了：适配全图，不重排
      void rf.setViewport(target, { duration: reduce ? 0 : 300 });
      return;
    }
    if (sameView || !prev || reduce) {
      // 同一张视图换了布局（方向重新决定、实测布局到了、文件改了）：卡片平滑移到新位置
      if (sameView && !reduce) {
        setPhase("relayout");
        const t = setTimeout(() => setPhase(""), 520);
        void rf.setViewport(target, { duration: 450 });
        return () => clearTimeout(t);
      }
      void rf.setViewport(target, { duration: 0 });
      return;
    }
    const vp = rf.getViewport();
    const toScreen = (b: { x: number; y: number; width: number; height: number }) => ({ x: vp.x + b.x * vp.zoom, y: vp.y + b.y * vp.zoom, w: b.width * vp.zoom, h: b.height * vp.zoom });
    // 让新画面里的某个框 b 先出现在屏幕矩形 s 的位置，再推到适配全图
    const from = (b: { x: number; y: number; width: number; height: number }, s: { x: number; y: number; w: number; h: number }): Viewport => {
      const zoom = Math.min(s.w / b.width, s.h / b.height);
      return { zoom, x: s.x + (s.w - b.width * zoom) / 2 - b.x * zoom, y: s.y + (s.h - b.height * zoom) / 2 - b.y * zoom };
    };
    const card = prev.layout.nodes[view.id];
    const backTo = prev.focus ? layout.nodes[prev.focus] : undefined;
    let start: Viewport | null = null;
    if (card && layout.frame) start = from(layout.frame, toScreen(card)); // 进入：上一屏的卡片 → 这一屏的图框
    else if (backTo && prev.layout.frame) start = from(backTo, toScreen(prev.layout.frame)); // 返回：上一屏的图框 → 这一屏的卡片
    setPhase("entering");
    if (start) {
      void rf.setViewport(start, { duration: 0 });
      requestAnimationFrame(() => void rf.setViewport(target, { duration: 560 }));
    } else void rf.setViewport(target, { duration: 0 });
    const t = setTimeout(() => setPhase(""), 700);
    return () => clearTimeout(t);
  }, [layout, view, size.w, size.h, rf, fitViewport]);

  // ---------- 浮窗挡住被点的卡片时，只平移画布让它露出来 ----------
  const topTab = top?.kind === "part" ? top.tab : "";
  useEffect(() => {
    if (!selected || !layout?.nodes[selected] || !wrapEl) return;
    const b = layout.nodes[selected];
    const raf = requestAnimationFrame(() => {
      const pop = document.querySelector<HTMLElement>(".pops:not(.pops-exit) .pop.top");
      if (!pop) return;
      const w = wrapEl.getBoundingClientRect();
      // offset*：浮窗的布局位置（不受进场动画的 transform 影响）；.pops 是 fixed inset 0，所以就是视口坐标
      const side = pop.offsetLeft > 40;
      const free = side
        ? { left: 0, top: 0, right: pop.offsetLeft - w.left, bottom: w.height }
        : { left: 0, top: 0, right: w.width, bottom: pop.offsetTop - w.top };
      const next = revealViewport(b, free, rf.getViewport());
      if (next) void rf.setViewport(next, { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320 });
    });
    return () => cancelAnimationFrame(raf);
  }, [selected, topTab, layout, wrapEl, rf]);

  // ---------- 交互 ----------
  const openPart = (id: string) => {
    const t = route.pops[route.pops.length - 1];
    if (t?.kind === "part" && t.id === id) return;
    const p = app.index.byId.get(id);
    navigate({ pops: [...route.pops, { kind: "part", id, tab: p && p.hasView && p.children === 0 ? "matrix" : "summary", open: [] }] });
  };
  /** 进入：先把镜头推近被点的卡片，再切到子视图（子视图那边接着从卡片展开） */
  const enter = async (id: string) => {
    if (!app.canEnter(id) || !layout) return;
    const b = layout.nodes[id];
    setPhase("leaving");
    const ready = loadView(id).catch(() => null);
    if (b && !matchMedia("(prefers-reduced-motion: reduce)").matches) await rf.fitBounds({ x: b.x, y: b.y, width: b.width, height: b.height }, { duration: 260, padding: 0.6 });
    await ready;
    navigate({ view: id, pops: [] });
  };
  const nodeIdOf = (id: string) => (id.startsWith("frame:") ? id.slice(6) : id);

  // ---------- 预览：悬停子部件数或"›"约 300 ms 弹出缩略图；移进浮窗保持，离开 150 ms 后关闭 ----------
  const [peek, setPeek] = useState<{ id: string; anchor: Anchor } | null>(null);
  const peekTimer = useRef(0);
  const anchorOf = (id: string): Anchor | null => {
    const el = wrapEl?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  const showPeek = (id: string) => {
    const anchor = anchorOf(id);
    if (anchor) setPeek({ id, anchor });
  };
  const closeSoon = () => {
    clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => setPeek(null), 150);
  };
  useEffect(() => {
    setPeek(null);
    return () => clearTimeout(peekTimer.current);
  }, [viewId]);
  useEffect(() => {
    if (!wrapEl) return;
    const trigger = (ev: Event) => (ev.target as Element).closest?.("[data-peek]") as HTMLElement | null;
    const over = (ev: PointerEvent) => {
      const t = trigger(ev);
      if (!t || ev.pointerType !== "mouse") return;
      const id = t.dataset.peek!;
      prefetchView(id);
      clearTimeout(peekTimer.current);
      peekTimer.current = window.setTimeout(() => showPeek(id), peek?.id === id ? 0 : 300);
    };
    const out = (ev: PointerEvent) => {
      const t = trigger(ev);
      if (!t || (ev.relatedTarget instanceof Node && t.contains(ev.relatedTarget))) return;
      closeSoon();
    };
    // 点"›"直接进入（触屏也一样），不触发卡片的单击（捕获阶段拦下，React Flow 收不到）
    const click = (ev: MouseEvent) => {
      const t = (ev.target as Element).closest?.("[data-peek-enter]") as HTMLElement | null;
      if (!t) return;
      ev.stopPropagation();
      ev.preventDefault();
      setPeek(null);
      void enter(t.dataset.peekEnter!);
    };
    wrapEl.addEventListener("pointerover", over);
    wrapEl.addEventListener("pointerout", out);
    wrapEl.addEventListener("click", click, true);
    return () => {
      wrapEl.removeEventListener("pointerover", over);
      wrapEl.removeEventListener("pointerout", out);
      wrapEl.removeEventListener("click", click, true);
    };
  });

  // 键盘：方向键在卡片间移动（必要时平移让它可见），Enter 打开浮窗，浮窗已开着时再按 Enter 进入，Shift+Enter 直接进入
  useEffect(() => {
    if (!layout) return;
    const keys: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.target instanceof Element && ev.target.closest("input, textarea, select, .pop, .peek")) return;
      const dir = keys[ev.key];
      if (dir) {
        ev.preventDefault();
        const ids = Object.keys(layout.nodes);
        if (!ids.length) return;
        // 第一次按：从选中的卡片开始，没有就从左上角的卡片开始（阅读顺序）
        const first = () => ids.reduce((a, b) => (layout.nodes[b].y + layout.nodes[b].x * 0.5 < layout.nodes[a].y + layout.nodes[a].x * 0.5 ? b : a));
        const next = focusId && layout.nodes[focusId] ? nearestInDirection(layout.nodes, focusId, dir) : selected && layout.nodes[selected] ? selected : first();
        if (!next) return;
        setFocusId(next);
        setHover({ id: next, related: adjacency.get(next) ?? new Set() });
        const b = layout.nodes[next];
        const vp = rf.getViewport();
        const sx = vp.x + b.x * vp.zoom;
        const sy = vp.y + b.y * vp.zoom;
        if (sx < 0 || sy < 0 || sx + b.width * vp.zoom > size.w || sy + b.height * vp.zoom > size.h)
          void rf.setCenter(b.x + b.width / 2, b.y + b.height / 2, { zoom: vp.zoom, duration: 220 });
      } else if (ev.key === " " && focusId) {
        // Space：显示或隐藏聚焦卡片的预览
        ev.preventDefault();
        if (peek?.id === focusId) setPeek(null);
        else if (app.canEnter(focusId)) showPeek(focusId);
      } else if (ev.key === "Escape" && peek) {
        setPeek(null);
      } else if (ev.key === "Enter" && focusId) {
        ev.preventDefault();
        const open = top?.kind === "part" && top.id === focusId;
        if ((ev.shiftKey || open) && app.canEnter(focusId)) void enter(focusId);
        else openPart(focusId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div ref={wrapRef} className={`flow diagram ${phase}`}>
      <ArrowDefs />
      {error && <div className="load-error">{error}</div>}
      <div className="focus-scope" ref={focusRef}>
      {layout && (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          defaultViewport={fitViewport(layout)}
          minZoom={0.1}
          maxZoom={3}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          zoomOnDoubleClick={false}
          onlyRenderVisibleElements={nodes.length > 150}
          attributionPosition="bottom-left"
          onNodeClick={(_, n) => {
            const id = nodeIdOf(n.id);
            clearTimeout(clickTimer.current);
            // 单击延迟一点，给双击留出判断时间
            clickTimer.current = window.setTimeout(() => openPart(id), app.canEnter(id) && id !== viewId ? 220 : 0);
          }}
          onNodeDoubleClick={(_, n) => {
            clearTimeout(clickTimer.current);
            const id = nodeIdOf(n.id);
            if (id !== viewId) void enter(id);
          }}
          onNodeMouseEnter={(_, n) => {
            setHover({ id: n.id, related: adjacency.get(n.id) ?? new Set() });
            const id = nodeIdOf(n.id);
            prefetchPart(id);
            if (app.canEnter(id)) prefetchView(id);
          }}
          onNodeMouseLeave={() => setHover(null)}
          onEdgeMouseEnter={(_, e) => setHover({ id: e.id, related: adjacency.get(e.id) ?? new Set() })}
          onEdgeMouseLeave={() => setHover(null)}
          onEdgeClick={(_, e) => (e.id.startsWith("sum:") ? openPart(e.id.slice(4)) : navigate({ pops: [...route.pops, { kind: "edge", view: viewId, edge: e.id }] }))}
          onPaneClick={() => route.pops.length && navigate({ pops: [] })}
          onMoveStart={() => setPeek(null)}
        />
      )}
      </div>
      {layout && <ZoomControls onFit={() => void rf.setViewport(fitViewport(layout), { duration: 300 })} />}
      <LabelClicks viewId={viewId} />
      {peek && (
        <PeekPreview
          key={peek.id}
          id={peek.id}
          anchor={peek.anchor}
          onOpen={() => {
            setPeek(null);
            void enter(peek.id);
          }}
          onPointerEnter={() => clearTimeout(peekTimer.current)}
          onPointerLeave={closeSoon}
        />
      )}
    </div>
  );
}

/** 两个方向的实测布局；ready 表示可以开始画（拿到了或等超时） */
function useMeasured(view: ViewJson | null, app: ReturnType<typeof useApp>): { ready: boolean; view: ViewJson | null } {
  const [state, setState] = useState<{ id: string; ready: boolean; view: ViewJson | null }>({ id: "", ready: false, view: null });
  useEffect(() => {
    if (!view) return;
    let alive = true;
    const typeLabels: Record<string, string> = { matrix: MATRIX_TYPE_LABEL };
    for (const t of app.index.linkTypes) typeLabels[t.id] = t.label;
    const dirs = Object.keys(view.layouts ?? { RIGHT: 1 }) as ("RIGHT" | "DOWN")[];
    setState({ id: view.id, ready: false, view: null });
    const timer = setTimeout(() => alive && setState((s) => (s.id === view.id && !s.ready ? { ...s, ready: true } : s)), 250);
    void Promise.all(dirs.map((d) => measuredLayout(app.index.version, view, d, typeLabels))).then((ls) => {
      if (!alive || ls.some((l) => !l)) return;
      const layouts = Object.fromEntries(dirs.map((d, i) => [d, ls[i]!]));
      setState({ id: view.id, ready: true, view: { ...view, layout: layouts.RIGHT ?? ls[0]!, layouts } });
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [view, app.index]);
  return state.id === view?.id ? state : { ready: false, view: null };
}

/** 连线标签在 EdgeLabelRenderer 里，不走 React Flow 的连线事件：在这里统一处理点击和悬停 */
function LabelClicks({ viewId }: { viewId: string }) {
  const route = useRoute();
  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as Element).closest?.(".edge-label[data-edge]") as HTMLElement | null;
      if (!el) return;
      ev.stopPropagation();
      navigate({ pops: [...route.pops, { kind: "edge", view: viewId, edge: el.dataset.edge! }] });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [route.pops, viewId]);
  return null;
}
