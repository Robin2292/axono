// 三种风格：id 用作输出文件名。A、C 已冻结（用 viewer.js + base.css）；B 是选定风格，单独打磨（viewer-b.js + base-b.css）
import type { LayoutSizes } from "../../src/layout.js";

export interface StyleDef {
  id: string;
  name: string;
  css: string;
  js: string;
  base: string;
  /** 强调色：写了就覆盖样式里的 --accent */
  accent?: string;
  /** 布局尺寸：根视图和其余视图可以不同（主次） */
  sizes?: { root: Partial<LayoutSizes>; view: Partial<LayoutSizes> };
  /** 连线标签嵌在线上（引擎布局选项） */
  inlineLabels?: boolean;
  /** 另外为这些示例各生成一份默认打开它的页面 */
  extraProjects?: string[];
}

export const STYLES: StyleDef[] = [
  { id: "a-starship", name: "A · 星际控制台", css: "styles/a-starship.css", js: "viewer.js", base: "base.css" },
  {
    id: "b-cards",
    name: "B · 清爽卡片",
    css: "styles/b-cards.css",
    js: "viewer-b.js",
    base: "base-b.css",
    accent: "#4f5bd5",
    sizes: {
      root: { nodeMinWidth: 300, nodeMaxWidth: 360, nodeHeight: 168, externalHeight: 96, namePxPerUnit: 11, nodeChrome: 80, labelHeight: 24, labelPxPerUnit: 6.6, labelPadding: 24, layerSpacing: 120, nodeSpacing: 56 },
      view: { nodeMinWidth: 200, nodeMaxWidth: 280, nodeHeight: 92, externalHeight: 74, namePxPerUnit: 9, nodeChrome: 60, labelHeight: 22, labelPxPerUnit: 6.4, labelPadding: 20, layerSpacing: 64, nodeSpacing: 32 },
    },
    inlineLabels: true,
    extraProjects: ["car"],
  },
  { id: "c-blueprint", name: "C · 工业蓝图", css: "styles/c-blueprint.css", js: "viewer.js", base: "base.css" },
];
