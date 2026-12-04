// 查看器（viewer/）的构建和开发服务器。开发时用核心库构建一个示例项目，提供 /data/*，改文件自动重建
// AXONO_PROJECT=examples/car pnpm viewer:dev
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { createDataServer } from "./src/serve.js";

function axonoData(): Plugin {
  return {
    name: "axono-data",
    async configureServer(server) {
      const project = path.resolve(process.env.AXONO_PROJECT ?? process.env.PARTSCOPE_PROJECT ?? "examples/nova-sample");
      const data = await createDataServer(project, { log: (m) => server.config.logger.info(`[axono] ${m}`) });
      server.middlewares.use(data.middleware);
      server.httpServer?.once("close", () => data.close());
    },
  };
}

export default defineConfig({
  root: "viewer",
  base: "./",
  // 单文件：JS 和 CSS 内联进 index.html，静态查看器双击（file://）就能打开；带 elkjs 的布局 Worker 单独成文件，用到时才加载
  plugins: [react(), axonoData(), viteSingleFile({ removeViteModuleLoader: true })],
  build: { outDir: "../dist/viewer", emptyOutDir: true, assetsInlineLimit: 0 },
  worker: { format: "es" },
});
