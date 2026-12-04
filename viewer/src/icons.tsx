// 自绘图标（16×16，描边用 currentColor）。整页只放一份 <symbol>，用 <use> 引用
import type { CSSProperties } from "react";

export const ICONS: Record<string, string> = {
  area: '<path d="M8 1.6 14 5v6L8 14.4 2 11V5z"/><path d="M8 5.2 11 7v3.2L8 12l-3-1.8V7z" opacity=".55"/>',
  entity: '<path d="M8 1.8 14 5v6.2L8 14.4 2 11.2V5z"/><path d="M2 5l6 3.2L14 5M8 8.2v6.2"/>',
  enum: '<circle cx="3.4" cy="4" r="1.1" fill="currentColor"/><circle cx="3.4" cy="8" r="1.1" fill="currentColor"/><circle cx="3.4" cy="12" r="1.1" fill="currentColor"/><path d="M6.8 4h7M6.8 8h7M6.8 12h5"/>',
  value: '<path d="M8 2.8 13.2 8 8 13.2 2.8 8z"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/>',
  rule: '<rect x="2" y="2.5" width="12" height="11" rx="1.2"/><path d="M2 6.3h12M6.2 2.5v11M10.1 2.5v11"/>',
  assembly: '<rect x="1.8" y="1.8" width="7.4" height="7.4" rx="1.2"/><rect x="6.8" y="6.8" width="7.4" height="7.4" rx="1.2"/>',
  component: '<path d="M5 2.2h6L14 8l-3 5.8H5L2 8z"/><circle cx="8" cy="8" r="2.1"/>',
  part: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>',
  "st-v1": '<circle cx="8" cy="8" r="4" fill="currentColor" stroke="none"/>',
  "st-later": '<circle cx="8" cy="8" r="4.4" stroke-dasharray="2.1 1.9"/>',
  "st-never": '<circle cx="8" cy="8" r="4.6"/><path d="M4.8 11.2 11.2 4.8"/>',
  children: '<rect x="2" y="2" width="12" height="12" rx="2.2"/><rect x="5.2" y="5.2" width="5.6" height="5.6" rx="1"/>',
  links: '<circle cx="4" cy="11.5" r="2"/><circle cx="12" cy="4.5" r="2"/><path d="M5.6 10.1 10.4 5.9"/>',
  enter: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  close: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  out: '<path d="M2.5 8h10M9 4.5 12.5 8 9 11.5"/>',
  in: '<path d="M13.5 8h-10M7 4.5 3.5 8 7 11.5"/>',
  both: '<path d="M3 8h10M5.8 5.2 3 8l2.8 2.8M10.2 5.2 13 8l-2.8 2.8"/>',
  self: '<path d="M4.6 11.2A4.6 4.6 0 1 1 11.6 11"/><path d="M11.8 7.8v3.4H8.4"/>',
  implicit: '<path d="M2 8h12" stroke-dasharray="1.4 2.4"/><circle cx="2.6" cy="8" r="1.3" fill="currentColor"/><circle cx="13.4" cy="8" r="1.3" fill="currentColor"/>',
  up: '<path d="M8 13.5V3M4.2 6.8 8 3l3.8 3.8"/>',
  external: '<path d="M9.5 2.5h4v4M13.5 2.5 7.8 8.2"/><path d="M11.5 9.5v4h-9v-9h4"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.6v.4"/>',
  doc: '<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M6.2 7.5h4M6.2 10h4"/>',
  tag: '<path d="M2.5 2.5h5.6l6 6-5.6 5.6-6-6z"/><circle cx="5.4" cy="5.4" r="1" fill="currentColor"/>',
  chev: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
minus: '<path d="M3.5 8h9"/>',
fit: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
diagram: '<rect x="1.8" y="2.5" width="5" height="4" rx="1"/><rect x="9.2" y="2.5" width="5" height="4" rx="1"/><rect x="5.5" y="9.5" width="5" height="4" rx="1"/><path d="M4.3 6.5v1.5h7.4V6.5M8 8v1.5"/>',
graph: '<circle cx="4" cy="4.5" r="1.8"/><circle cx="12" cy="3.8" r="1.5"/><circle cx="8.5" cy="11.5" r="2"/><circle cx="2.8" cy="12" r="1.2"/><path d="M5.6 5.4 7.4 9.8M10.8 5 9.3 9.7M5.7 4.3l4.8-.4M4 12h2.5"/>',
search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4 13.5 13.5"/>',
  copy: '<rect x="5.2" y="5.2" width="8.6" height="8.6" rx="1.6"/><path d="M10.8 2.8V2.6A1.4 1.4 0 0 0 9.4 1.2H3.6a1.4 1.4 0 0 0-1.4 1.4v5.8a1.4 1.4 0 0 0 1.4 1.4h.2"/>',
  grid: '<rect x="1.8" y="4.2" width="9.6" height="9.6" rx="1.6"/><path d="M4.6 2.2h8a1.4 1.4 0 0 1 1.4 1.4v8"/>',
  overview: '<rect x="2" y="2" width="5.2" height="5.2" rx="1.2"/><rect x="8.8" y="2" width="5.2" height="5.2" rx="1.2"/><rect x="2" y="8.8" width="5.2" height="5.2" rx="1.2"/><rect x="8.8" y="8.8" width="5.2" height="5.2" rx="1.2"/>',
};

const SPRITE = Object.entries(ICONS)
  .map(([id, d]) => `<symbol id="i-${id}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
  .join("");

export function IconSprite() {
  return <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPRITE }} />;
}

export function Icon({ name, label, className = "", style }: { name: string; label?: string; className?: string; style?: CSSProperties }) {
  return (
    <span className={`ico ico-${name} ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} title={label} style={style}>
      <svg viewBox="0 0 16 16">
        <use href={`#i-${ICONS[name] ? name : "part"}`} />
      </svg>
    </span>
  );
}

export const KindIcon = ({ kind, label, className = "" }: { kind: string; label?: string; className?: string }) => (
  <Icon name={ICONS[kind] ? kind : "part"} label={label} className={`kind kind-${kind} ${className}`} />
);

export const StatusIcon = ({ status, label }: { status?: string; label?: string }) =>
  status ? <Icon name={`st-${status}`} label={label ?? status} className={`status st-${status}`} /> : null;
