// 截图（不是测试）：SHOTS=1 pnpm screenshots → viewer/screenshots/
import { type Page, expect, test } from "@playwright/test";
import { CAR, NOVA, node } from "./helpers";

test.skip(!process.env.SHOTS, "只在 SHOTS=1 时截图");
const DIR = "viewer/screenshots";
const at = (base: string, r: object) => `${base}#${encodeURIComponent(JSON.stringify({ mode: "diagram", pops: [], ...r }))}`;
const settle = (page: Page, ms = 900) => page.waitForTimeout(ms);
const shot = (page: Page, name: string) => page.screenshot({ path: `${DIR}/${name}.png` });

test.describe("desktop 1440×900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("nova", async ({ page }) => {
    await page.goto(at(NOVA, { view: "root" }));
    await expect(node(page, "精灵")).toBeVisible();
    await settle(page);
    await shot(page, "nova-1-root");

    await page.goto(at(NOVA, { view: "精灵" }));
    await expect(node(page, "精灵物种")).toBeVisible();
    await settle(page);
    await node(page, "精灵物种").hover();
    await settle(page, 400);
    await shot(page, "nova-2-hover");

    await page.mouse.move(5, 300);
    await page.goto(at(NOVA, { view: "精灵", pops: [{ kind: "part", id: "精灵物种", tab: "links", open: [] }, { kind: "part", id: "属性", tab: "summary", open: [] }] }));
    await expect(page.locator(".pop.under")).toHaveCount(1);
    await settle(page);
    await shot(page, "nova-3-stack");

    await page.goto(at(NOVA, { view: "精灵", pops: [{ kind: "part", id: "精灵物种", tab: "body", open: ["字段"] }] }));
    await expect(page.locator(".pop .md table")).toBeVisible();
    await settle(page);
    await shot(page, "nova-4-markdown");

    await page.goto(at(NOVA, { view: "root", pops: [{ kind: "part", id: "栖息偏好", tab: "matrix", open: [] }] }));
    await expect(page.locator("table.matrix")).toBeVisible();
    await settle(page);
    await shot(page, "nova-5-matrix");

    await page.goto(at(NOVA, { view: "root", mode: "graph" }));
    await expect(page.locator(".flow.graph.ready")).toBeVisible();
    await settle(page);
    await shot(page, "nova-6-graph");

    // 进入过渡中的一帧：双击后镜头正在推近卡片 / 图框正在展开
    await page.goto(at(NOVA, { view: "root" }));
    await expect(node(page, "精灵")).toBeVisible();
    await settle(page);
    await node(page, "精灵").dblclick();
    await page.waitForTimeout(420);
    await shot(page, "nova-7-transition");

    await page.goto(at(NOVA, { view: "属性" }));
    await expect(node(page, "草")).toBeVisible();
    await settle(page);
    await page.keyboard.press("ArrowRight");
    await settle(page, 300);
    await shot(page, "nova-8-keyboard-ports");

    // 悬停"›"：完整的子视图预览
    await page.goto(at(NOVA, { view: "root" }));
    await expect(node(page, "精灵")).toBeVisible();
    await settle(page);
    await node(page, "精灵").locator(".enter-hit").hover();
    await expect(page.locator(".peek .react-flow__node").first()).toBeVisible();
    await settle(page, 600);
    await shot(page, "nova-9-peek");

    // 点连线：按方向、连接文字分组的明细
    await page.mouse.move(5, 300);
    const edge = await page.locator(".react-flow__edge").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")).find((id) => id?.includes("精灵") && id.includes("世界")));
    await page.goto(at(NOVA, { view: "root", pops: [{ kind: "edge", view: "root", edge }] }));
    await expect(page.locator(".pop .link-group").first()).toBeVisible();
    await settle(page);
    await shot(page, "nova-10-edge-detail");

    // 点 logo：视图切换面板；全部视图页
    await page.goto(at(NOVA, { view: "精灵" }));
    await expect(node(page, "精灵物种")).toBeVisible();
    await page.locator(".brand").click();
    await expect(page.locator(".switcher")).toBeVisible();
    await settle(page, 300);
    await shot(page, "nova-11-switcher");
    await page.goto(at(NOVA, { view: ":all" }));
    await expect(page.locator(".ov-card .thumb").first()).toBeVisible();
    await settle(page);
    await shot(page, "nova-12-all-views");
  });

  test("car", async ({ page }) => {
    await page.goto(CAR);
    await expect(node(page, "动力总成")).toBeVisible();
    await settle(page);
    await shot(page, "car-1-root");
    await page.goto(at(CAR, { view: "底盘" }));
    await expect(node(page, "汽车")).toBeVisible();
    await settle(page);
    await shot(page, "car-2-ancestor");
  });
});

test.describe("mobile 375×812", () => {
  test.use({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test("nova and car", async ({ page }) => {
    await page.goto(at(NOVA, { view: "root" }));
    await expect(node(page, "精灵")).toBeVisible();
    await settle(page);
    await shot(page, "nova-m1-root");
    await page.goto(at(NOVA, { view: "精灵", pops: [{ kind: "part", id: "精灵物种", tab: "links", open: [] }] }));
    await expect(page.locator(".pop.top h2")).toBeVisible();
    await settle(page);
    await shot(page, "nova-m2-sheet");
    await page.goto(at(NOVA, { view: "root", pops: [{ kind: "part", id: "栖息偏好", tab: "matrix", open: [] }] }));
    await expect(page.locator("table.matrix")).toBeVisible();
    await settle(page);
    await shot(page, "nova-m3-matrix");
    await page.goto(CAR);
    await expect(node(page, "动力总成")).toBeVisible();
    await settle(page);
    await shot(page, "car-m1-root");
  });
});
