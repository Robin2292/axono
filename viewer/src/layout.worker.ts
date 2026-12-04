// 用浏览器实测的方框和标签尺寸重新跑 ELK（核心库的 layoutView），避免引擎按字号估算的误差
import { layoutView, type LayoutOptions, type ViewLayout } from "../../src/layout";
import type { PartView } from "../../src/views";

export interface LayoutIn {
  key: string;
  view: PartView;
  options: LayoutOptions;
}
export interface LayoutOut {
  key: string;
  layout?: ViewLayout;
  error?: string;
  ms: number;
}

self.onmessage = async (ev: MessageEvent<LayoutIn>) => {
  const t0 = performance.now();
  try {
    const layout = await layoutView(ev.data.view, ev.data.options);
    (self as unknown as Worker).postMessage({ key: ev.data.key, layout, ms: Math.round(performance.now() - t0) } satisfies LayoutOut);
  } catch (e) {
    (self as unknown as Worker).postMessage({ key: ev.data.key, error: String(e), ms: Math.round(performance.now() - t0) } satisfies LayoutOut);
  }
};
