// 预览：悬停有子部件的卡片的"子部件数"或"›"时，弹出这个部件子视图的缩略图，右上角"打开"直接进入。
// 缩略图用 views/<id>.json 里引擎算好的坐标画，不可交互
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "./context";
import { loadView } from "./data";
import { Icon, KindIcon } from "./icons";
import { peekPosition, pickLayout, type Anchor } from "./logic";

export type { Anchor };
import { roundedPath } from "./flow-parts";
import type { ViewJson } from "./types";

export const PEEK_W = 280;
const MAP_W = PEEK_W - 16;
const MAP_H = 132;

/** 文字截断到大约 maxPx 宽（10px 字：汉字约 10px，其余约 6px） */
function fit(text: string, maxPx: number): string {
  let w = 0;
  let out = "";
  for (const ch of text) {
    const cw = /[⺀-￿]/.test(ch) ? 10 : 6;
    if (w + cw > maxPx) return out.length ? `${out}…` : "";
    w += cw;
    out += ch;
  }
  return out;
}

function Thumb({ view }: { view: ViewJson }) {
  const L = pickLayout(view, MAP_W, MAP_H);
  const box = L.frame ?? { x: 0, y: 0, width: L.width, height: L.height };
  const s = Math.min(MAP_W / box.width, MAP_H / box.height);
  // 宽而矮的图：缩略图跟着变矮，不留大片空白
  const H = Math.max(72, Math.min(MAP_H, Math.round(box.height * s + 12)));
  const ox = (MAP_W - box.width * s) / 2 - box.x * s;
  const oy = (H - box.height * s) / 2 - box.y * s;
  const P = (p: { x: number; y: number }) => ({ x: ox + p.x * s, y: oy + p.y * s });
  const kids = view.children.map((c) => ({ c, b: L.nodes[c.id] })).filter((k) => k.b);
  return (
    <svg className="peek-map" width={MAP_W} height={H} viewBox={`0 0 ${MAP_W} ${H}`} aria-hidden="true">
      {L.frame && <rect className="pm-frame" x={ox + box.x * s} y={oy + box.y * s} width={box.width * s} height={box.height * s} rx={Math.min(10, 26 * s)} />}
      {view.edges.map((e) => {
        const el = L.edges[e.id];
        return el && el.points.length > 1 ? <path key={e.id} className="pm-edge" d={roundedPath(el.points.map(P), 4)} /> : null;
      })}
      {kids.map(({ c, b }) => {
        const p = P(b);
        const w = b.width * s;
        const h = b.height * s;
        const label = h >= 13 ? fit(c.name, w - 10) : "";
        return (
          <g key={c.id}>
            <rect className={`pm-card st-${c.status || "none"}`} x={p.x} y={p.y} width={w} height={h} rx={Math.min(5, 14 * s)} />
            {label && (
              <text className="pm-name" x={p.x + 5} y={p.y + Math.min(h / 2, 12) + 3.5}>
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function PeekPreview({ id, anchor, onOpen, onPointerEnter, onPointerLeave }: { id: string; anchor: Anchor; onOpen: () => void; onPointerEnter: () => void; onPointerLeave: () => void }) {
  const app = useApp();
  const [view, setView] = useState<ViewJson | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<ReturnType<typeof peekPosition> | null>(null);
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
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 190;
    setPos(peekPosition(anchor, { w: PEEK_W, h }, window.innerWidth, window.innerHeight));
  }, [anchor, view]);
  const p = app.index.byId.get(id);
  const kids = app.index.childrenOf.get(id)?.length ?? 0;
  return (
    <div
      ref={ref}
      className={`peek side-${pos?.side ?? "below"}`}
      role="dialog"
      aria-label={`${app.nameOf(id)} 的预览`}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: PEEK_W }}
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
      <div className="peek-body">{view ? <Thumb view={view} /> : <div className={`peek-skel ${failed ? "failed" : ""}`}>{failed ? "预览加载失败" : ""}</div>}</div>
    </div>
  );
}
