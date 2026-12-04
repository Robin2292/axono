// 查看器的布局规格：方框按查看器的字号估算，根视图用大卡片（主次），连线标签嵌在线上。
// 数值和样张 B（prototypes/viewer-styles/styles.ts）一致；改查看器字号时一起改这里
import type { LayoutSizes } from "./layout.js";

export interface ViewerProfile {
  root: Partial<LayoutSizes>;
  view: Partial<LayoutSizes>;
  inlineLabels: boolean;
  /** 子视图里和外部的连线默认收起（悬停或选中时才画），外部连线不参与排版 */
  collapseExternal: boolean;
  /** 两种方向都算，查看器按屏幕比例挑 */
  directions: ("RIGHT" | "DOWN")[];
}

export const VIEWER_PROFILE: ViewerProfile = {
  root: { nodeMinWidth: 300, nodeMaxWidth: 360, nodeHeight: 168, externalHeight: 96, namePxPerUnit: 11, nodeChrome: 80, labelHeight: 24, labelPxPerUnit: 6.6, labelPadding: 24, layerSpacing: 120, nodeSpacing: 56 },
  view: { nodeMinWidth: 200, nodeMaxWidth: 280, nodeHeight: 92, externalHeight: 74, namePxPerUnit: 9, nodeChrome: 60, labelHeight: 22, labelPxPerUnit: 6.4, labelPadding: 20, layerSpacing: 64, nodeSpacing: 32 },
  inlineLabels: true,
  collapseExternal: true,
  directions: ["RIGHT", "DOWN"],
};
