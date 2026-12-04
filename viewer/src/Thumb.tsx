// 视图缩略图：用 views/<id>.json 里引擎算好的坐标画成小 SVG（全部视图页的卡片用），不可交互
import { roundedPath } from "./flow-parts";
import { pickLayout } from "./logic";
import type { ViewJson } from "./types";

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

export function Thumb({ view, w, h }: { view: ViewJson; w: number; h: number }) {
  const pad = 10;
  const L = pickLayout(view, w, h);
  const box = L.frame ?? { x: 0, y: 0, width: L.width, height: L.height };
  const s = Math.min((w - 2 * pad) / box.width, (h - 2 * pad) / box.height);
  const ox = (w - box.width * s) / 2 - box.x * s;
  const oy = (h - box.height * s) / 2 - box.y * s;
  const P = (p: { x: number; y: number }) => ({ x: ox + p.x * s, y: oy + p.y * s });
  const kids = view.children.map((c) => ({ c, b: L.nodes[c.id] })).filter((k) => k.b);
  return (
    <svg className="thumb" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {L.frame && <rect className="pm-frame" x={ox + box.x * s} y={oy + box.y * s} width={box.width * s} height={box.height * s} rx={Math.min(10, 26 * s)} />}
      {view.edges.map((e) => {
        const el = L.edges[e.id];
        return el && el.points.length > 1 ? <path key={e.id} className="pm-edge" d={roundedPath(el.points.map(P), 4)} /> : null;
      })}
      {kids.map(({ c, b }) => {
        const p = P(b);
        const bw = b.width * s;
        const bh = b.height * s;
        const label = bh >= 13 ? fit(c.name, bw - 10) : "";
        return (
          <g key={c.id}>
            <rect className={`pm-card st-${c.status || "none"}`} x={p.x} y={p.y} width={bw} height={bh} rx={Math.min(5, 14 * s)} />
            {label && (
              <text className="pm-name" x={p.x + 5} y={p.y + Math.min(bh / 2, 12) + 3.5}>
                {label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
