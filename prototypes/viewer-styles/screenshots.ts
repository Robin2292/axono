// 截图：用本机 Chrome 无头模式打开 out/<风格>.html#<状态>，截 1440×900，再用 sips 缩到 1000px 宽
// 用法：pnpm mockups && pnpm mockups:shots   →  prototypes/viewer-styles/screenshots/<风格>-<状态>.png
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { STYLES } from "./styles.js";

const HERE = import.meta.dirname;
const OUT = path.join(HERE, "out");
const SHOTS = path.join(HERE, "screenshots");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * 查看器状态和 viewer 里的 state 一致：{ proj, view, pops, hover? }
 * mobile 用手机宽度截；page 换一个页面（如 b-cards-car）；play 是额外的查询参数（不加 ?still，截过渡中的一帧）
 */
interface Shot {
  id: string;
  state: unknown;
  mobile?: boolean;
  page?: string;
  play?: string;
}
/** A、C 的画面（冻结） */
const STATES: Shot[] = [
  { id: "1-root", state: { proj: "nova", view: "root", pops: [] } },
  {
    id: "2-popover",
    state: { proj: "nova", view: "精灵", pops: [{ kind: "part", id: "精灵物种", tab: "body", open: ["字段"] }] },
  },
  {
    id: "3-two-layers",
    state: {
      proj: "nova",
      view: "精灵",
      pops: [
        { kind: "part", id: "精灵物种", tab: "links", open: [] },
        { kind: "part", id: "属性", tab: "summary", open: [] },
      ],
    },
  },
  { id: "4-breadcrumb-subview", state: { proj: "nova", view: "属性", pops: [] } },
  { id: "5-matrix", state: { proj: "nova", view: "root", pops: [{ kind: "part", id: "栖息偏好", tab: "matrix", open: [] }] } },
  { id: "6-ancestor", state: { proj: "car", view: "底盘", pops: [] } },
  { id: "7-hover", state: { proj: "nova", view: "精灵", pops: [], hover: "精灵物种" } },
  {
    id: "8-mobile",
    mobile: true,
    state: { proj: "nova", view: "精灵", pops: [{ kind: "part", id: "精灵物种", tab: "links", open: [] }] },
  },
];

/** B（选定风格）的画面 */
const nova = (view: string, pops: unknown[] = [], extra: object = {}) => ({ proj: "nova", view, pops, ...extra });
const B_STATES: Shot[] = [
  { id: "1-root", state: nova("root") },
  { id: "2-hover", state: nova("精灵", [], { hover: "精灵物种" }) },
  {
    id: "3-stack",
    state: nova("精灵", [
      { kind: "part", id: "精灵物种", tab: "links", open: [] },
      { kind: "part", id: "属性", tab: "summary", open: [] },
    ]),
  },
  { id: "4-markdown", state: nova("精灵", [{ kind: "part", id: "精灵物种", tab: "body", open: ["字段"] }]) },
  { id: "5-transition", state: nova("root"), play: "play=enter:精灵&freeze=0.1" },
  { id: "6-matrix", state: nova("root", [{ kind: "part", id: "栖息偏好", tab: "matrix", open: [] }]) },
  { id: "7-mobile", mobile: true, state: nova("精灵", [{ kind: "part", id: "精灵物种", tab: "links", open: [] }]) },
  { id: "8-car-root", page: "b-cards-car", state: { proj: "car", view: "root", pops: [] } },
  { id: "9-car-ancestor", page: "b-cards-car", state: { proj: "car", view: "底盘", pops: [] } },
];

async function main() {
  // 用法：pnpm mockups:shots [风格 id …]；不写就全部重拍
  const only = process.argv.slice(2);
  if (!existsSync(CHROME)) throw new Error(`找不到 Chrome：${CHROME}`);
  await mkdir(SHOTS, { recursive: true });
  for (const s of STYLES) {
    if (only.length && !only.includes(s.id)) continue;
    for (const st of s.id === "b-cards" ? B_STATES : STATES) {
      const file = path.join(OUT, `${st.page ?? s.id}.html`);
      if (!existsSync(file)) throw new Error(`先运行 pnpm mockups（缺少 ${file}）`);
      let url = `${pathToFileURL(file).href}?${st.play ?? "still"}#${encodeURIComponent(JSON.stringify(st.state))}`;
      const png = path.join(SHOTS, `${s.id}-${st.id}.png`);
      if (st.mobile) {
        // Chrome 窗口有最小宽度，直接开 375 宽会被裁；放进 600 宽窗口里居中的 375×812 iframe，再居中裁出来
        const frame = path.join(OUT, `_mobile-${s.id}.html`);
        await writeFile(frame, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000}iframe{border:0;width:375px;height:812px;display:block;margin:0 auto}</style><iframe src="${url}"></iframe>`);
        url = pathToFileURL(frame).href;
      }
      execFileSync(CHROME, [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        `--force-device-scale-factor=${st.mobile ? 2 : 1}`,
        st.mobile ? "--window-size=600,812" : "--window-size=1440,900",
        `--virtual-time-budget=${st.play ? 600 : 1500}`,
        `--screenshot=${png}`,
        url,
      ], { stdio: "ignore" });
      if (st.mobile) execFileSync("sips", ["--cropToHeightWidth", "1624", "750", png], { stdio: "ignore" });
      else execFileSync("sips", ["--resampleWidth", "1000", png], { stdio: "ignore" });
      console.log(`wrote ${path.relative(process.cwd(), png)}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
