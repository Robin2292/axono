// 标签不压卡片：在真实规模的模型上，所有视图、两种方向、查看器规格（嵌在线上的标签、外部连线收起）下，
// 每个标签框（含汇总线的"×N"）都不和任何卡片框（含图框标题区、外部那一列的小标题）相交。Nova 世界模型不在本机时只测仓库里的示例
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildViewerView } from "../src/build.js";
import { type Box, frameTitleBand } from "../src/layout.js";
import { Model } from "../src/model.js";
import { loadProject } from "../src/parse.js";
import { viewIds } from "../src/views.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const NOVA_WORLD = process.env.AXONO_NOVA ?? path.resolve(ROOT_DIR, "../Nova-design/03-世界模型");
const projects = [path.join(ROOT_DIR, "examples/nova-sample"), path.join(ROOT_DIR, "examples/car"), ...(existsSync(NOVA_WORLD) ? [NOVA_WORLD] : [])];
const hits = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe.each(projects)("labels never cover cards: %s", (dir) => {
  it("every view, both directions", async () => {
    const model = new Model(await loadProject(dir));
    const bad: string[] = [];
    for (const id of viewIds(model)) {
      const v = await buildViewerView(model, id);
      for (const [dirName, L] of Object.entries(v.layouts!)) {
        const cards: [string, Box][] = Object.entries(L!.nodes);
        if (L!.frame) cards.push(["(图框标题)", frameTitleBand(L!.frame)]);
        if (L!.externalTitle) cards.push(["(外部小标题)", L!.externalTitle]);
        const all = [...Object.entries(L!.edges), ...Object.entries(L!.summaries ?? {}).map(([k, e]) => [`汇总线→${k}`, e] as const)];
        for (const [eid, e] of all)
          for (const [cid, c] of cards) if (e.label && hits(e.label, c)) bad.push(`${id} ${dirName}: ${eid} 的标签「${e.label.text}」压住 ${cid}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);
});
