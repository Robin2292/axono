// 在浏览器里量卡片和连线标签需要的宽度（canvas measureText，用和样式表一致的字体），交给 Worker 重新布局
import { VIEWER_PROFILE } from "../../src/profile";
import type { LayoutOptions, ViewLayout } from "../../src/layout";
import type { LayoutIn, LayoutOut } from "./layout.worker";
import type { ViewJson } from "./types";

let ctx: CanvasRenderingContext2D | null = null;
function textPx(text: string, font: string): number {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * 14;
  ctx.font = font;
  return ctx.measureText(text).width;
}
function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** 和 styles.css 对应的卡片尺寸：内边距、图标、间距（改样式时一起改） */
const CHROME = {
  lg: { pad: 40 + 2, icon: 32, gap: 8, status: 18, role: 21, min: 300, max: 360, font: "600 20px" },
  // role：外部 / 上级卡片标题右边的"↗ 12"连接数徽标
  md: { pad: 28 + 2, icon: 24, gap: 8, status: 18, role: 21 + 60, min: 200, max: 280, font: "600 15px" },
};

export function measureView(view: ViewJson): NonNullable<LayoutOptions["measured"]> {
  const family = cssVar("--font", "system-ui, sans-serif");
  const tier = view.id === "root" ? CHROME.lg : CHROME.md;
  const nodes: Record<string, { width: number }> = {};
  const all = [...view.children.map((c) => ({ x: c, role: false })), ...view.externals.map((x) => ({ x, role: true }))];
  for (const { x, role } of all) {
    const name = textPx(x.name, `${tier.font} ${family}`);
    const w = tier.pad + tier.icon + tier.gap + name + (x.status ? tier.status : 0) + (role ? tier.role : 0) + 6;
    nodes[x.id] = { width: Math.round(Math.min(tier.max, Math.max(tier.min, w))) };
  }
  const labels: Record<string, { width: number }> = {};
  const labelFont = `11.5px ${family}`;
  const layout = view.layout;
  for (const e of [...view.edges, ...view.externalEdges]) {
    const text = layout.edges[e.id]?.label?.text;
    if (text) labels[e.id] = { width: Math.ceil(textPx(text, labelFont) + 20 + 2) };
  }
  return { nodes, labels };
}

// ---------- Worker ----------
let worker: Worker | null = null;
let broken = false;
const cache = new Map<string, Promise<ViewLayout | null>>();
const waiting = new Map<string, (l: ViewLayout | null) => void>();

function getWorker(): Worker | null {
  if (broken) return null;
  if (!worker) {
    try {
      // 不内联：带着 elkjs 比较大，用到时才加载；静态 file:// 打开时加载不了，回退到引擎坐标
      worker = new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (ev: MessageEvent<LayoutOut>) => {
        if (ev.data.error) console.warn(`[axono] layout ${ev.data.key}: ${ev.data.error}`);
        else console.debug(`[axono] measured layout ${ev.data.key}: ${ev.data.ms} ms`);
        waiting.get(ev.data.key)?.(ev.data.layout ?? null);
        waiting.delete(ev.data.key);
      };
      worker.onerror = () => {
        broken = true;
        for (const r of waiting.values()) r(null);
        waiting.clear();
      };
    } catch {
      broken = true;
      return null;
    }
  }
  return worker;
}

/** 用实测尺寸重新布局（按 版本 + 视图 + 方向 缓存）；Worker 不可用时返回 null，调用方用引擎坐标 */
export function measuredLayout(version: string, view: ViewJson, direction: "RIGHT" | "DOWN", typeLabels: Record<string, string>): Promise<ViewLayout | null> {
  const key = `${version}:${view.id}:${direction}`;
  let p = cache.get(key);
  if (p) return p;
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  p = new Promise<ViewLayout | null>((resolve) => {
    waiting.set(key, resolve);
    const sizes = view.id === "root" ? VIEWER_PROFILE.root : VIEWER_PROFILE.view;
    const { generator: _g, layout: _l, layouts: _ls, ...pv } = view;
    const msg: LayoutIn = { key, view: pv, options: { direction, sizes, inlineLabels: VIEWER_PROFILE.inlineLabels, collapseExternal: VIEWER_PROFILE.collapseExternal, typeLabels, measured: measureView(view) } };
    w.postMessage(msg);
  });
  cache.set(key, p);
  return p;
}
