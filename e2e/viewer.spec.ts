import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { CAR, NOVA, node, route } from "./helpers";

test("root view: large cards; rollup lines carry no counts and open a grouped detail", async ({ page }) => {
  await page.goto(NOVA);
  for (const id of ["世界", "精灵", "栖息偏好"]) await expect(node(page, id).locator(".card.tier-lg")).toBeVisible();
  // 一对部件一条线，汇总连接不在线上写"偏好 ×15"
  await expect(page.locator(".edge-label", { hasText: "×" })).toHaveCount(0);
  const ids = await page.locator(".react-flow__edge").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
  const pairs = ids.map((id) => id!.replace(/^e:/, "").split("->").sort().join("|"));
  expect(new Set(pairs).size).toBe(pairs.length);
  // 点线：明细按方向、再按连接文字分组
  await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view: "root", mode: "diagram", pops: [{ kind: "edge", view: "root", edge: ids.find((id) => id!.includes("精灵") && id!.includes("世界")) }] }))}`);
  const pop = page.locator(".pop.top");
  await expect(pop.locator(".link-group").first()).toBeVisible();
  await expect(pop.locator(".link-kind-head", { hasText: "偏好" })).toContainText("15");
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
  // 没有本机服务：只有"复制引用"，没有"在编辑器中打开"
  await expect(page.locator(".pop.top .pop-actions .btn")).toHaveCount(1);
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

test("matrix-implied links: dotted line when a pair has only them, plain wording in the popover", async ({ page }) => {
  await page.goto(NOVA);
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
  // 外部卡片有一条常显的汇总线，线上标"×条数"（不再用卡片上的徽标）
  await expect(node(page, "世界").locator(".ext-count")).toHaveCount(0);
  await expect(page.locator('.react-flow__edge[data-id="sum:世界"] .pv-edge.summary')).toHaveCount(1);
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
      const cards = [...document.querySelectorAll(".card, .frame-title, .canvas-note")].map((c) => ({ id: c.textContent?.slice(0, 12), r: rect(c) }));
      const labels = [...document.querySelectorAll(".edge-label")].filter((l) => getComputedStyle(l).opacity !== "0");
      return labels.flatMap((l) => cards.filter((c) => hit(rect(l), c.r)).map((c) => `${l.textContent} × ${c.id}`));
    });
    expect(bad, view).toEqual([]);
  }
});

const at = (view: string) => `${NOVA}#${encodeURIComponent(JSON.stringify({ view, mode: "diagram", pops: [] }))}`;

test("sub-views: every outside card has an always-visible summary line (×N) under a 相关的其他分区 heading; hovering fades it in favour of the detailed links", async ({ page }) => {
  await page.goto(at("精灵"));
  await expect(node(page, "精灵物种")).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator(".canvas-note")).toHaveText("相关的其他分区");
  const outside = await page.locator(".card.role-external").evaluateAll((els) => els.map((e) => e.closest(".react-flow__node")!.getAttribute("data-id")!));
  expect(outside.length).toBeGreaterThan(0);
  for (const id of outside) {
    const label = page.locator(`.edge-label.summary`).filter({ hasText: /^×\d+$/ });
    await expect(label.first()).toBeVisible();
    const path = page.locator(`.react-flow__edge[data-id="sum:${id}"] .react-flow__edge-path`);
    await expect(path).toHaveCount(1);
    expect(Number(await path.evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThan(0.3);
  }
  // 汇总线上的数字等于外部卡片和本视图之间的连接条数
  const labels = await page.locator(".edge-label.summary").allTextContents();
  expect(labels.length).toBe(outside.length);
  // 悬停一张内部卡片：它的具体外部连线画出来，汇总线淡下去
  const sumOpacity = () => page.locator('.react-flow__edge[data-id="sum:世界"] .react-flow__edge-path').evaluate((e) => Number(getComputedStyle(e).opacity));
  const before = await sumOpacity();
  await node(page, "属性").hover();
  await page.waitForTimeout(450);
  expect(await sumOpacity()).toBeLessThan(before);
  // 悬停汇总线本身：画出它代表的具体连线
  await page.mouse.move(5, 300);
  await page.waitForTimeout(400);
  const box = (await page.locator('.react-flow__edge[data-id="sum:世界"] .react-flow__edge-path').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(450);
  const shown = await page.locator(".pv-edge.collapsed.hl").count();
  expect(shown).toBeGreaterThan(0);
});

test("root view has no summary lines and no outside heading", async ({ page }) => {
  await page.goto(NOVA);
  await expect(node(page, "精灵")).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator(".pv-edge.summary")).toHaveCount(0);
  await expect(page.locator(".canvas-note")).toHaveCount(0);
});

test("hover preview: hovering a card’s › shows its full sub-view (real cards and lines) beside the card; 打开 enters it", async ({ page }) => {
  await page.goto(NOVA);
  const card = node(page, "精灵");
  await expect(card).toBeVisible();
  await page.waitForTimeout(600);
  await card.locator(".enter-hit").hover();
  const peek = page.locator(".peek");
  await expect(peek).toBeVisible({ timeout: 2000 });
  await expect(peek.locator(".peek-name")).toHaveText("精灵");
  await expect(peek.locator(".peek-count")).toHaveText(/\d+ 个子部件/);
  // 预览里是完整的子视图：真实的卡片（带名字），不是缩略图
  await expect(peek.locator(".react-flow__node .card").first()).toBeVisible();
  await expect(peek.locator(".react-flow__node", { hasText: "精灵物种" })).toBeVisible();
  // 浮窗不盖住被悬停的卡片
  const a = (await card.boundingBox())!;
  const b = (await peek.boundingBox())!;
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlap).toBe(false);
  // 移进浮窗保持打开；离开后关闭
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(400);
  await expect(peek).toBeVisible();
  await page.mouse.move(5, 300);
  await expect(peek).toHaveCount(0, { timeout: 1500 });
  // 再悬停，点"打开"：进入子视图
  await card.locator(".enter-hit").hover();
  await expect(peek).toBeVisible({ timeout: 2000 });
  await peek.locator(".peek-open").hover();
  await peek.locator(".peek-open").click();
  await expect.poll(async () => (await route(page)).view).toBe("精灵");
  await expect(node(page, "精灵物种")).toBeVisible();
});

test("hover preview: outside cards have a › chip with the same preview; clicking › enters directly", async ({ page }) => {
  await page.goto(at("精灵"));
  await expect(node(page, "精灵物种")).toBeVisible();
  await page.waitForTimeout(800);
  const chip = node(page, "世界").locator(".peek-chip");
  await chip.hover();
  await expect(page.locator(".peek .peek-name")).toHaveText("世界", { timeout: 2000 });
  await page.mouse.move(5, 300);
  await expect(page.locator(".peek")).toHaveCount(0, { timeout: 1500 });
  await chip.click();
  await expect.poll(async () => (await route(page)).view).toBe("世界");
  await expect(page.locator(".pop")).toHaveCount(0);
});

test("hover preview: Space toggles the preview of the focused card; Enter still opens the popover", async ({ page }) => {
  await page.goto(NOVA);
  await expect(node(page, "精灵")).toBeVisible();
  await page.waitForTimeout(600);
  await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
  // 方向键走到一张能进入的卡片（不能进入的卡片按 Space 没有预览）
  for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"]) {
    await page.keyboard.press(key);
    if (await page.locator(".card.kfocus.has-view").count()) break;
  }
  const focused = await page.locator(".card.kfocus.has-view").evaluate((e) => e.closest(".react-flow__node")!.getAttribute("data-id"));
  await page.keyboard.press(" ");
  await expect(page.locator(".peek .peek-name")).toHaveText(focused!);
  await page.keyboard.press(" ");
  await expect(page.locator(".peek")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator(".pop.top h2")).toHaveText(focused!);
});

test("logo opens the view switcher: search, keyboard, current view highlighted; 全部视图 shows every view as a card", async ({ page }) => {
  await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view: "精灵", mode: "diagram", pops: [] }))}`);
  await page.locator(".brand").click();
  const sw = page.locator(".switcher");
  await expect(sw).toBeVisible();
  await expect(sw.locator(".sw-item.current")).toHaveAttribute("aria-label", "精灵");
  // 搜索 + Enter 打开第一个匹配
  await sw.locator("input").fill("世界");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await route(page)).view).toBe("世界");
  await expect(sw).toHaveCount(0);
  // Esc 关闭；点"全部视图"进入总览页
  await page.locator(".brand").click();
  await page.keyboard.press("Escape");
  await expect(sw).toHaveCount(0);
  await page.locator(".brand").click();
  await sw.locator(".sw-item.all").click();
  await expect.poll(async () => (await route(page)).view).toBe(":all");
  const cards = page.locator(".ov-card");
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  await expect(cards.first().locator(".thumb")).toBeVisible();
  await page.locator(".ov-search input").fill("精灵");
  await cards.filter({ has: page.locator(".ov-name", { hasText: /^精灵$/ }) }).click();
  await expect.poll(async () => (await route(page)).view).toBe("精灵");
});

test("part popover: 在编辑器中打开 asks the local server; 复制引用 copies [[id]]", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${NOVA}#${encodeURIComponent(JSON.stringify({ view: "root", mode: "diagram", pops: [{ kind: "part", id: "精灵", tab: "summary", open: [] }] }))}`);
  const pop = page.locator(".pop.top");
  // 不真的打开编辑器：拦下请求，只检查发出去的是什么
  let asked = "";
  await page.route("**/open?*", (r) => {
    asked = `${r.request().method()} ${new URL(r.request().url()).searchParams.get("id")} ${r.request().headers()["x-axono"]}`;
    return r.fulfill({ status: 204 });
  });
  await pop.locator(".pop-actions .btn", { hasText: "在编辑器中打开" }).click();
  await expect(pop.locator(".pop-actions-note")).toHaveText("已在编辑器中打开");
  expect(asked).toBe("POST 精灵 1");
  await pop.locator(".pop-actions .btn", { hasText: "复制引用" }).click();
  await expect(pop.locator(".pop-actions-note")).toHaveText("已复制 [[精灵]]");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("[[精灵]]");
});
