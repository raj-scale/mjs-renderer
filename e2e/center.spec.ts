import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

const SMALL = "flowchart LR\n  A[One] --> B[Two] --> C[Three]";
const SMALL_GROUPS = [["n:A", "n:B", "e:L_A_B_0"], ["n:C", "e:L_B_C_0"]];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

async function open(page: Page, source: string, groups: string[][], size = { width: 1000, height: 700 }) {
  await seedPresentation(page, "centered", source, groups, { mode: "instant" });
  await page.getByRole("row", { name: /centered/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize(size);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.waitForTimeout(400);
  return pres;
}

/** How far the diagram's centre is from the window's centre, in pixels. */
const offCentre = (p: Page) =>
  p.evaluate(() => {
    const r = document.querySelector(".present .static-diagram svg")!.getBoundingClientRect();
    return { dx: Math.round(r.left + r.width / 2 - innerWidth / 2), dy: Math.round(r.top + r.height / 2 - innerHeight / 2), fitsX: r.width <= innerWidth, fitsY: r.height <= innerHeight };
  });
const expectCentred = async (p: Page, why: string) => {
  await expect.poll(async () => { const o = await offCentre(p); return Math.max(Math.abs(o.dx), Math.abs(o.dy)); }, { message: why }).toBeLessThanOrEqual(2);
};

test("a diagram that fits is centred in the window, sideways and up and down", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  const o = await offCentre(pres);
  expect(o.fitsX && o.fitsY).toBe(true);
  await expectCentred(pres, "step 0");
  // and it is not simply stuck in the corner
  const r = await pres.locator(".present .static-diagram svg").evaluate((s) => s.getBoundingClientRect().toJSON());
  expect(r.left).toBeGreaterThan(50);
  expect(r.top).toBeGreaterThan(50);
});

test("it stays centred as groups are revealed, because nothing needs to scroll", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  for (let n = 1; n <= 2; n++) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await pres.waitForTimeout(700);
    await expectCentred(pres, `step ${n}`);
  }
  await page.keyboard.press("ArrowLeft");
  await pres.waitForTimeout(500);
  await expectCentred(pres, "back to step 1");
});

test("it stays centred while zooming in and out about the middle, and Reset view re-centres", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  for (const key of ["-", "-", "-", "-"]) {
    await pres.keyboard.press(key);
    await pres.waitForTimeout(400);
    await expectCentred(pres, `zoomed out (${key})`);
  }
  for (let i = 0; i < 8; i++) {
    await pres.keyboard.press("+");
    await pres.waitForTimeout(350);
  }
  await expectCentred(pres, "zoomed in past the window"); // still the middle of the diagram in the middle of the window
  await page.getByRole("button", { name: "Reset view" }).click();
  await pres.waitForTimeout(700);
  await expectCentred(pres, "after Reset view");
  const w = await pres.locator(".present .static-diagram svg").evaluate((s) => s.getBoundingClientRect().width);
  expect(w).toBeLessThan(1000);
});

test("zooming out below the window size drops back to centred, even from a scrolled-away view", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  for (let i = 0; i < 8; i++) {
    await pres.keyboard.press("+");
    await pres.waitForTimeout(350);
  }
  await pres.mouse.move(500, 350);
  await pres.mouse.down();
  await pres.mouse.move(100, 100, { steps: 5 }); // drag the view well away from the middle
  await pres.mouse.up();
  await pres.keyboard.press("0");
  await pres.waitForTimeout(700);
  await expectCentred(pres, "after reset from a panned view");
});

test("a diagram bigger than the window starts with its middle in the middle of the window", async ({ page }) => {
  const pres = await open(page, SAMPLE, SAMPLE_GROUPS, { width: 700, height: 500 });
  const o = await offCentre(pres);
  expect(o.fitsY).toBe(false); // the sample is taller than this window
  await expectCentred(pres, "oversize at step 0");
  // it can be scrolled further both ways from there
  const s = await pres.evaluate(() => scrollY);
  expect(s).toBeGreaterThan(100);
});

test("a layout flip re-centres the diagram", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  await page.getByLabel("Layout").selectOption("vertical");
  await expect.poll(() => pres.locator(".present .static-diagram svg").evaluate((s) => (s as unknown as SVGSVGElement).viewBox.baseVal.height > (s as unknown as SVGSVGElement).viewBox.baseVal.width)).toBe(true);
  await expectCentred(pres, "after flipping to vertical");
  await page.getByLabel("Layout").selectOption("written");
  await expect.poll(() => pres.locator(".present .static-diagram svg").evaluate((s) => (s as unknown as SVGSVGElement).viewBox.baseVal.width > (s as unknown as SVGSVGElement).viewBox.baseVal.height)).toBe(true);
  await expectCentred(pres, "after flipping back");
});

test("resizing the window keeps the diagram centred", async ({ page }) => {
  const pres = await open(page, SMALL, SMALL_GROUPS);
  // the window opens in fullscreen, which cannot be resized: leave it first
  if (await pres.evaluate(() => !!document.fullscreenElement)) await pres.evaluate(() => document.exitFullscreen());
  await expect.poll(() => pres.evaluate(() => !document.fullscreenElement)).toBe(true);
  await pres.setViewportSize({ width: 1400, height: 900 });
  await expectCentred(pres, "larger window");
  await pres.setViewportSize({ width: 760, height: 520 });
  await expectCentred(pres, "smaller window");
});

test("when a group appears outside the view the window still follows it, and Reset view comes back to the centre", async ({ page }) => {
  const pres = await open(page, SAMPLE, SAMPLE_GROUPS, { width: 700, height: 500 });
  const centre = await pres.evaluate(() => scrollY);
  await page.getByRole("button", { name: "Next ▶" }).click(); // group 1 is at the top, away from the centre
  await expect.poll(() => pres.evaluate(() => scrollY)).toBeLessThan(centre - 50);
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect.poll(() => pres.evaluate(() => scrollY)).toBe(centre);
});
