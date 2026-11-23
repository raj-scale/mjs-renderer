import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

async function control(page: Page, size = { width: 1800, height: 800 }) {
  await page.setViewportSize(size);
  await freshLibrary(page);
  await seedPresentation(page, "a-fairly-long-presentation-name", SAMPLE, SAMPLE_GROUPS, { notes: true, mode: "instant" });
  await page.getByRole("row", { name: /a-fairly-long/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}
const head = (page: Page) => page.locator("header.ctl-head");
const status = (page: Page) => page.getByTestId("window-status");

test("the header is grouped into zones: the presentation, display settings, the presentation window, and End presentation", async ({ page }) => {
  await control(page);
  const h = head(page);
  await expect(h.locator(".ctl-id").getByRole("link", { name: "← Library" })).toBeVisible();
  await expect(h.locator(".ctl-id").getByRole("heading", { level: 1 })).toHaveText("a-fairly-long-presentation-name");
  await expect(h.locator(".ctl-id").getByRole("link", { name: "Edit" })).toBeVisible();
  const settings = h.getByRole("group", { name: "Display settings" });
  await expect(settings.getByLabel("Reveal style")).toBeVisible();
  await expect(settings.getByLabel("Layout")).toBeVisible();
  const win = h.getByRole("group", { name: "Presentation window" });
  await expect(win.getByTestId("window-status")).toBeVisible();
  await expect(win.getByRole("button", { name: "Open presentation window" })).toBeVisible();
  await expect(h.locator(".ctl-end").getByRole("button", { name: "End presentation", exact: true })).toBeVisible();
});

test("on a wide screen everything is on one row, left to right in that order", async ({ page }) => {
  await control(page);
  const x = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
  const id = await x(page.locator(".ctl-id"));
  const settings = await x(page.locator(".ctl-settings"));
  const win = await x(page.locator(".ctl-window"));
  const end = await x(page.locator(".ctl-end"));
  expect(id.x).toBeLessThan(settings.x);
  expect(settings.x).toBeLessThan(win.x);
  expect(win.x).toBeLessThan(end.x);
  expect(Math.abs(settings.y - win.y)).toBeLessThan(30); // one row
  expect(Math.abs(win.y - end.y)).toBeLessThan(30);
  expect((await head(page).boundingBox())!.height).toBeLessThan(90);
});

test("the controls share one look: same height, rounded, and a clear primary action", async ({ page }) => {
  await control(page);
  const sizeOf = async (loc: ReturnType<Page["locator"]>) => Math.round((await loc.boundingBox())!.height);
  expect(await sizeOf(page.getByRole("button", { name: "Open presentation window" }))).toBe(36);
  expect(await sizeOf(page.getByRole("button", { name: "End presentation", exact: true }))).toBe(36);
  expect(await sizeOf(head(page).getByLabel("Reveal style"))).toBe(34);
  expect(await sizeOf(head(page).getByLabel("Layout"))).toBe(34);
  const primary = await page.getByRole("button", { name: "Open presentation window" }).evaluate((b) => getComputedStyle(b).backgroundColor);
  const danger = await page.getByRole("button", { name: "End presentation", exact: true }).evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(primary).not.toBe(danger); // the main action stands out; the destructive one is quiet until hovered
  expect(danger).toBe("rgb(255, 255, 255)");
  expect(await page.getByRole("button", { name: "Open presentation window" }).evaluate((b) => parseFloat(getComputedStyle(b).borderRadius))).toBeGreaterThanOrEqual(8);
});

test("the window status is a pill that says what state it is in", async ({ page }) => {
  await control(page);
  await expect(status(page)).toHaveText("No presentation window");
  await expect(status(page)).toHaveClass(/none/);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Open presentation window" }).click()]);
  await expect(status(page)).toHaveText("Presentation window open");
  await expect(status(page)).toHaveClass(/open/);
  const green = await status(page).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(green).not.toBe("rgb(241, 245, 249)"); // not the neutral grey
  await expect(page.getByRole("button", { name: "Send to other display" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Focus presentation window" })).toBeVisible();
  await pres.close();
  await expect(status(page)).toHaveText("Presentation window closed");
  await expect(status(page)).toHaveClass(/closed/);
  await expect(page.getByRole("button", { name: "Send to other display" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reopen presentation window" })).toBeVisible();
});

for (const size of [{ width: 1280, height: 800 }, { width: 1000, height: 800 }]) {
  test(`at ${size.width}px the header wraps onto a second row without overflowing or crushing the name`, async ({ page }) => {
    await control(page, size);
    await page.getByRole("button", { name: "Open presentation window" }).click();
    await expect(status(page)).toHaveText("Presentation window open");
    const overflow = await head(page).evaluate((h) => h.scrollWidth - h.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const name = await page.locator(".ctl-name h1").evaluate((e) => ({ shown: e.clientWidth, full: e.scrollWidth }));
    expect(name.shown).toBeGreaterThan(120); // still readable, even if it has to end in an ellipsis
    for (const b of ["Send to other display", "Focus presentation window"]) await expect(page.getByRole("button", { name: b })).toBeInViewport();
    await expect(page.getByRole("button", { name: "End presentation", exact: true })).toBeInViewport();
    const document = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(document).toBeLessThanOrEqual(1); // the page itself never scrolls sideways
  });
}

test("the selects have visible labels and work", async ({ page }) => {
  await control(page);
  await expect(page.locator(".ctl-field span", { hasText: "Reveal style" })).toBeVisible();
  await expect(page.locator(".ctl-field span", { hasText: "Layout" })).toBeVisible();
  await head(page).getByLabel("Reveal style").selectOption("animated");
  await expect(head(page).getByLabel("Reveal style")).toHaveValue("animated");
  await head(page).getByLabel("Layout").selectOption("horizontal");
  await expect(head(page).getByLabel("Layout")).toHaveValue("horizontal");
});

test("axe finds nothing in the header in any window state", async ({ page }) => {
  await control(page);
  const scan = async () => (await new AxeBuilder({ page }).include("header.ctl-head").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(await scan()).toEqual([]);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Open presentation window" }).click()]);
  await expect(status(page)).toHaveText("Presentation window open");
  expect(await scan()).toEqual([]);
  await pres.close();
  await expect(status(page)).toHaveText("Presentation window closed");
  expect(await scan()).toEqual([]);
});
