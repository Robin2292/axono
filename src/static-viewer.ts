// 静态查看器：把构建好的查看器（dist/viewer）复制到 .axono/viewer/，并把数据另存成 data/*.js。
// 双击 index.html（file://）时浏览器不让 fetch 本地文件，但允许用普通 <script> 加载，所以数据用脚本包一层，仍然按需加载
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 查看器的构建产物：dist/viewer（从 dist/*.js 或 src/*.ts 运行都能找到） */
export function viewerDistDir(): string | undefined {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(here, "viewer"), path.join(here, "..", "dist", "viewer")].find((d) => existsSync(path.join(d, "index.html")));
}

/** 数据脚本：data/<rel>.js 里调用 __axonoData("<rel>.json", …) */
export function dataScript(rel: string, json: string): string {
  return `window.__axonoData(${JSON.stringify(rel)},${json});\n`;
}

/**
 * 写出 .axono/viewer/：index.html（打上静态标记）、布局 Worker、data/ 下 index、views、parts 的脚本版。
 * 查看器没构建过时返回 null（只写 JSON 生成物）
 */
export async function writeStaticViewer(outDir: string): Promise<string[] | null> {
  const dist = viewerDistDir();
  if (!dist) return null;
  const dir = path.join(outDir, "viewer");
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  await mkdir(path.join(dir, "data"), { recursive: true });
  const written: string[] = [];
  for (const f of await readdir(dist)) {
    if (f.endsWith(".map")) continue;
    const src = path.join(dist, f);
    const dst = path.join(dir, f);
    if (f === "index.html") {
      const html = (await readFile(src, "utf8")).replace("<head>", "<head>\n    <script>window.AXONO_STATIC = true;</script>");
      await writeFile(dst, html);
    } else await copyFile(src, dst);
    written.push(dst);
  }
  const copy = async (rel: string) => {
    const json = await readFile(path.join(outDir, rel), "utf8");
    const dst = path.join(dir, "data", rel.replace(/\.json$/, ".js"));
    await mkdir(path.dirname(dst), { recursive: true });
    await writeFile(dst, dataScript(rel, json));
    written.push(dst);
  };
  await copy("index.json");
  for (const sub of ["views", "parts"]) for (const f of await readdir(path.join(outDir, sub))) if (f.endsWith(".json")) await copy(`${sub}/${f}`);
  return written;
}
