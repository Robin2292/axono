import { expect, test } from "@playwright/test";
import { NOVA, node } from "./helpers";

test("mobile: popover is a bottom sheet with a scrim; tapping the scrim closes it", async ({ page }) => {
  await page.goto(NOVA);
  await node(page, "精灵").tap();
  const sheet = page.locator(".pop.top");
  await expect(sheet.locator("h2")).toHaveText("精灵");
  await page.waitForTimeout(600);
  const box = (await sheet.boundingBox())!;
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(375);
  expect(Math.round(box.y + box.height)).toBe(812);
  await expect(page.locator(".scrim.on")).toBeVisible();
  await page.locator(".scrim").click({ position: { x: 180, y: 40 } });
  await expect(page.locator(".pop")).toHaveCount(0);
});

test("mobile: no horizontal overflow and 44px zoom buttons", async ({ page }) => {
  await page.goto(NOVA);
  await expect(node(page, "精灵")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  const b = (await page.locator(".zoom-controls button").first().boundingBox())!;
  expect(Math.round(b.width)).toBeGreaterThanOrEqual(44);
});

test("mobile: tapping a card's › enters directly (no hover preview on touch)", async ({ page }) => {
  await page.goto(NOVA);
  const card = node(page, "精灵");
  await expect(card).toBeVisible();
  await page.waitForTimeout(600);
  await card.locator(".enter-hit").tap();
  await expect(node(page, "精灵物种")).toBeVisible();
  await expect(page.locator(".peek")).toHaveCount(0);
  await expect(page.locator(".pop")).toHaveCount(0);
});
