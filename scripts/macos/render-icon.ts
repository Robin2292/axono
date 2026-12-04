// 把 icon.svg 渲染成 macOS 图标需要的各个尺寸（用本机 Chrome）。
// 用法：pnpm exec tsx scripts/macos/render-icon.ts <输出的 .iconset 文件夹>
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const out = process.argv[2];
if (!out) throw new Error("usage: render-icon.ts <out.iconset>");
const svg = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "icon.svg"), "utf8");
await mkdir(out, { recursive: true });

const sizes = [16, 32, 128, 256, 512];
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
for (const base of sizes) {
  for (const scale of [1, 2]) {
    const px = base * scale;
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(
      `<html><body style="margin:0;background:transparent;overflow:hidden">${svg.replace("<svg ", `<svg style="display:block" width="${px}" height="${px}" `)}</body></html>`,
    );
    const name = scale === 1 ? `icon_${base}x${base}.png` : `icon_${base}x${base}@2x.png`;
    await page.locator("svg").screenshot({ path: path.join(out, name), omitBackground: true });
  }
}
await browser.close();
