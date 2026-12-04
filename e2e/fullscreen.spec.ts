import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

/** Opens the presentation window. It starts fullscreen when the browser allows it (it does in headless Chromium); these tests are about
 * the window outside fullscreen, so by default it is left first (`leave: false` keeps what the window did by itself). */
async function openWindow(page: Page, leave = true) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  if (leave && (await isFullscreen(pres))) {
    await pres.evaluate(() => document.exitFullscreen());
    await expect.poll(() => isFullscreen(pres)).toBe(false);
  }
  return pres;
}
const isFullscreen = (p: Page) => p.evaluate(() => !!document.fullscreenElement);
const hint = (p: Page) => p.getByTestId("fullscreen-hint");
const controls = (p: Page) => p.locator("button, input, textarea, select, a, header, nav").count();

test("the presentation window opens in fullscreen by default, and the hint is not shown", async ({ page }) => {
  const pres = await openWindow(page, false);
  await expect.poll(() => isFullscreen(pres)).toBe(true);
  await expect(hint(pres)).toHaveCount(0);
});

test("the window offers a clear fullscreen button, because Chrome shows an address bar on popups and a page cannot hide it", async ({ page }) => {
  const pres = await openWindow(page);
  await expect(hint(pres)).toBeVisible();
  await expect(hint(pres)).toContainText("Go fullscreen to hide the address bar");
  expect(await isFullscreen(pres)).toBe(false);
});

test("clicking it enters fullscreen and the hint goes away, leaving a window with nothing but the diagram", async ({ page }) => {
  const pres = await openWindow(page);
  await pres.getByRole("button", { name: /Go fullscreen/ }).click();
  await expect.poll(() => isFullscreen(pres)).toBe(true);
  await expect(hint(pres)).toHaveCount(0);
  expect(await controls(pres)).toBe(0); // nothing to appear in the video
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
});

test("leaving fullscreen brings the hint back", async ({ page }) => {
  const pres = await openWindow(page);
  await pres.getByRole("button", { name: /Go fullscreen/ }).click();
  await expect.poll(() => isFullscreen(pres)).toBe(true);
  await pres.evaluate(() => document.exitFullscreen());
  await expect(hint(pres)).toBeVisible();
});

test("the F key toggles fullscreen, also with the pen chosen", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("radio", { name: /^Pen/ }).click();
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  await pres.keyboard.press("f");
  await expect.poll(() => isFullscreen(pres)).toBe(true);
  await pres.keyboard.press("F");
  await expect.poll(() => isFullscreen(pres)).toBe(false);
});

test("a double-click toggles fullscreen with the hand, but not with the pen", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("radio", { name: /^Pen/ }).click();
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  await pres.mouse.dblclick(500, 400);
  await pres.waitForTimeout(400);
  expect(await isFullscreen(pres)).toBe(false);

  await page.getByRole("radio", { name: /^Hand/ }).click();
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "hand");
  await pres.mouse.dblclick(500, 400);
  await expect.poll(() => isFullscreen(pres)).toBe(true);
});

test("the hint can be hidden, and stays hidden after a reload", async ({ page }) => {
  const pres = await openWindow(page);
  await pres.getByRole("button", { name: "Hide this hint" }).click();
  await expect(hint(pres)).toHaveCount(0);
  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect(hint(pres)).toHaveCount(0);
});

test("the hint is not part of the canvas: clicking it does not draw or pan", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("radio", { name: /^Pen/ }).click();
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  const before = await pres.evaluate(() => ({ y: scrollY, strokes: document.querySelector('[data-testid="drawing"]')!.getAttribute("data-strokes") }));
  await pres.getByRole("button", { name: "Hide this hint" }).click();
  expect(await pres.evaluate(() => document.querySelector('[data-testid="drawing"]')!.getAttribute("data-strokes"))).toBe(before.strokes);

  await pres.evaluate(() => sessionStorage.removeItem("dp-hide-fs-hint"));
  await pres.reload();
  await page.getByRole("radio", { name: /^Hand/ }).click();
  await expect(hint(pres)).toBeVisible();
  const y = await pres.evaluate(() => scrollY);
  const box = (await pres.getByRole("button", { name: /Go fullscreen/ }).boundingBox())!;
  await pres.mouse.move(box.x + 4, box.y + 4);
  await pres.mouse.down();
  await pres.mouse.move(box.x + 4, box.y + 60, { steps: 4 });
  await pres.mouse.up();
  expect(await pres.evaluate(() => scrollY)).toBe(y); // a drag that starts on the hint does not pan
});

test("the control screen explains how to keep the address bar out of a recording", async ({ page }) => {
  await expect(page.getByText("To keep the address bar out of a recording")).toBeVisible();
  await expect(page.getByText("Go fullscreen")).toBeVisible();
});
