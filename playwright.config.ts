// 查看器的端到端测试：本机 Chrome（channel: chrome，不下载浏览器），起两个 axono view 服务
// 运行：pnpm test:e2e（会先构建查看器）
import { defineConfig, devices } from "@playwright/test";
import { CAR_PORT, NOVA_PORT } from "./e2e/ports";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { channel: "chrome", headless: true, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 }, channel: "chrome" }, testMatch: /mobile\.spec/ },
  ],
  webServer: [
    { command: `pnpm -s axono view examples/nova-sample --port ${NOVA_PORT} --no-open`, url: `http://127.0.0.1:${NOVA_PORT}/data/index.json`, reuseExistingServer: false, timeout: 60_000 },
    { command: `pnpm -s axono view examples/car --port ${CAR_PORT} --no-open`, url: `http://127.0.0.1:${CAR_PORT}/data/index.json`, reuseExistingServer: false, timeout: 60_000 },
  ],
});
