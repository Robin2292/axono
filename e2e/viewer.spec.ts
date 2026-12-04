import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { CAR, NOVA, node, route } from "./helpers";

test("root view: large cards and rollup labels", async ({ page }) => {
  await page.goto(NOVA);
  for (const id of ["世界", "精灵", "栖息偏好"]) await expect(node(page, id).locator(".card.tier-lg")).toBeVisible();
  await expect(page.locator(".edge-label", { hasText: "偏好 ×15" })).toBeVisible();
});

test("click opens a popover; a chip stacks another; Esc closes layer by layer", async ({ page }) => {
  await page.goto(NOVA);
  await node(page, "精灵").click();
  const top = page.locator(".pop.top");
  await expect(top.locator("h2")).toHaveText("精灵");
  await top.locator(".chip", { hasText: "精灵物种" }).click();
  await expect(page.locator(".pop.top h2")).toHaveText("精灵物种");
  await expect(page.locator(".pop.under")).toHaveCount(1);
  await page.locator(".pop.top .tab", { hasText: "正文" }).click();
  await page.locator(".pop.top .sec-head", { hasText: "字段" }).click();
  await expect(page.locator(".pop.top .md table")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pop.top h2")).toHaveText("精灵");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pop")).toHaveCount(0);
});

test("double-click enters a sub-view; breadcrumb and browser back return", async ({ page }) => {
  await page.goto(NOVA);
  await node(page, "精灵").dblclick();
  await expect(page.locator(".frame .frame-name")).toHaveText("精灵");
  await expect(node(page, "精灵物种")).toBeVisible();
  await expect(page.locator(".crumb.current")).toHaveText("精灵");
  expect((await route(page)).view).toBe("精灵");
  await page.goBack();
  await expect(node(page, "世界")).toBeVisible();
  expect((await route(page)).view).toBe("root");
  await page.goForward();
  await expect(page.locator(".frame .frame-name")).toHaveText("精灵");
  await page.locator(".crumb").first().click();
  await expect(node(page, "栖息偏好")).toBeVisible();
});

test("matrix popover shows values and blank cells as 不出现", async ({ page }) => {
  await page.goto(NOVA);
  await node(page, "栖息偏好").click();
  await expect(page.locator(".pop.top table.matrix")).toBeVisible();
  await expect(page.locator("table.matrix td.blank")).toHaveCount(17);
  await expect(page.locator("table.matrix td.blank").first()).toHaveText("不出现");
  await expect(page.locator("table.matrix td.v-偏好").first()).toBeVisible();
});

test("keyboard: arrows move focus, Enter opens, Enter again enters, Backspace goes up", async ({ page }) => {
  await page.goto(NOVA);
  await expect(node(page, "精灵")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".card.kfocus")).toHaveCount(1);
  // 走到"精灵"
  const on = async () => (await page.locator('.react-flow__node[data-id="精灵"] .card.kfocus').count()) > 0;
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) for (let i = 0; i < 4 && !(await on()); i++) await page.keyboard.press(key);
  await expect(page.locator('.react-flow__node[data-id="精灵"] .card.kfocus')).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".pop.top h2")).toHaveText("精灵");
  await page.keyboard.press("Enter");
  await expect(page.locator(".frame .frame-name")).toHaveText("精灵");
  await page.keyboard.press("Backspace");
  await expect(node(page, "世界")).toBeVisible();
});

test("self relations, ancestor box and status icons", async ({ page }) => {
  await page.goto(NOVA);
  await node(page, "精灵").dblclick();
  await node(page, "精灵物种").click();
  await expect(page.locator(".pop.top .group", { hasText: "自身关系" }).locator(".link")).toHaveCount(2);
  await expect(node(page, "种群数量").locator(".ico.status.st-never")).toHaveCount(1);
  await page.goto(`${CAR}#${encodeURIComponent(JSON.stringify({ mode: "diagram", view: "底盘", pops: [] }))}`);
  await expect(node(page, "汽车").locator(".card.role-ancestor")).toBeVisible();
});

test("graph view (G) draws dots for the whole subtree", async ({ page }) => {
  await page.goto(NOVA);
  await expect(node(page, "精灵")).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.locator(".flow.graph.ready")).toBeVisible();
  expect(await page.locator(".dot").count()).toBeGreaterThan(25);
});

test("car: the only top-level part opens directly, breadcrumb still starts at the overview", async ({ page }) => {
  await page.goto(CAR);
  await expect(page.locator(".frame .frame-name")).toHaveText("汽车");
  await expect(node(page, "动力总成")).toBeVisible();
  await expect(page.locator(".crumb")).toHaveCount(2);
});

test("static viewer from axono build opens over file://", async ({ page }) => {
  execFileSync("pnpm", ["-s", "axono", "build", "examples/car"], { stdio: "ignore" });
  await page.goto(pathToFileURL(path.resolve("examples/car/.axono/viewer/index.html")).href);
  await expect(node(page, "动力总成")).toBeVisible();
  await node(page, "底盘").click();
  await expect(page.locator(".pop.top h2")).toHaveText("底盘");
});

test("opening and closing a popover keeps the layout: same direction, same node positions; the card stays visible", async ({ page }) => {
  const positions = () =>
    page.locator(".react-flow__node").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-id"), (e as HTMLElement).style.transform])));
  // 画布缩放（只允许平移，不重新适配）
  const zoom = () => page.locator(".react-flow__viewport").evaluate((e) => /scale\(([\d.]+)\)/.exec((e as HTMLElement).style.transform)?.[1]);
  for (const [view, card] of [["世界", "区域特征"], ["root", "栖息偏好"]] as const) {
    await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view, mode: "diagram", pops: [] }))}`);
    await expect(node(page, card)).toBeVisible();
    await page.waitForTimeout(800);
    const before = await positions();
    const z = await zoom();
    expect(Object.keys(before).length).toBeGreaterThan(2);
    await node(page, card).click();
    await expect(page.locator(".pop.top")).toBeVisible();
    if (view === "root") await page.locator(".pop.top .tab", { hasText: "矩阵" }).click(); // 宽浮窗
    await page.waitForTimeout(700);
    expect(await positions()).toEqual(before);
    expect(await zoom()).toBe(z);
    // 被点的卡片没有被浮窗挡住（必要时画布平移过）
    const c = (await node(page, card).boundingBox())!;
    const p = (await page.locator(".pop.top").boundingBox())!;
    expect(c.x + c.width).toBeLessThanOrEqual(p.x);
    await page.keyboard.press("Escape");
    await expect(page.locator(".pop")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await positions()).toEqual(before);
  }
});

test("matrix-implied links: plain labels, their own dotted line, plain wording in the popover", async ({ page }) => {
  await page.goto(NOVA);
  for (const text of ["行：属性", "列：区域特征"]) {
    const label = page.locator(".edge-label.implicit", { hasText: text });
    await expect(label).toBeVisible();
    await expect(label).not.toContainText("×");
  }
  await expect(page.locator(".pv-edge.implicit")).toHaveCount(2);
  await expect(page.locator(".edge-label", { hasText: "矩阵" })).toHaveCount(0);
  await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view: "root", mode: "diagram", pops: [{ kind: "part", id: "属性", tab: "links", open: [] }] }))}`);
  await expect(page.locator(".pop.top")).toContainText("用本部件做行的表");
  await expect(page.locator(".pop.top")).not.toContainText("矩阵行");
});

test("sub-views: links to the outside are collapsed; hover or select a card to draw them", async ({ page }) => {
  await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view: "精灵", mode: "diagram", pops: [] }))}`);
  await expect(node(page, "精灵物种")).toBeVisible();
  await page.waitForTimeout(800);
  const shown = () =>
    page.locator(".pv-edge.collapsed").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "0").length);
  const total = await page.locator(".pv-edge.collapsed").count();
  expect(total).toBeGreaterThan(0);
  expect(await shown()).toBe(0);
  // 外部卡片上有连接数徽标
  await expect(node(page, "世界").locator(".ext-count .num")).toHaveText(/^\d+$/);
  // 悬停一张内部卡片：只画出和它相关的外部连线
  await node(page, "属性").hover();
  await page.waitForTimeout(400);
  const n = await shown();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(total);
  // 悬停外部卡片：画出它的连线
  await page.mouse.move(5, 300);
  await page.waitForTimeout(400);
  expect(await shown()).toBe(0);
  await node(page, "世界").hover();
  await page.waitForTimeout(400);
  expect(await shown()).toBeGreaterThan(0);
  // 选中（打开浮窗）：鼠标移开后仍然画着
  await node(page, "属性").click();
  await expect(page.locator(".pop.top")).toBeVisible();
  await page.mouse.move(5, 300);
  await page.waitForTimeout(400);
  expect(await page.locator(".pv-edge.collapsed.pinned").count()).toBeGreaterThan(0);
  expect(await shown()).toBe(await page.locator(".pv-edge.collapsed.pinned").count());
});

test("no visible edge label overlaps a card (DOM boxes)", async ({ page }) => {
  for (const view of ["root", "精灵", "世界"]) {
    await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view, mode: "diagram", pops: [] }))}`);
    await expect(page.locator(".react-flow__node").first()).toBeVisible();
    await page.waitForTimeout(900);
    const bad = await page.evaluate(() => {
      const rect = (e: Element) => e.getBoundingClientRect();
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const cards = [...document.querySelectorAll(".card, .frame-title")].map((c) => ({ id: c.textContent?.slice(0, 12), r: rect(c) }));
      const labels = [...document.querySelectorAll(".edge-label")].filter((l) => getComputedStyle(l).opacity !== "0");
      return labels.flatMap((l) => cards.filter((c) => hit(rect(l), c.r)).map((c) => `${l.textContent} × ${c.id}`));
    });
    expect(bad, view).toEqual([]);
  }
});
