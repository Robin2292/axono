import { defineConfig } from "vitest/config";

export default defineConfig({
  // 核心库的测试 + 查看器里不依赖 DOM 的逻辑测试；端到端测试在 e2e/（Playwright）
  test: { include: ["test/**/*.test.ts", "viewer/src/**/*.test.ts"] },
});
