import { expect, test, type Locator, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation, shownKeys } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

const cumulative = (n: number) => SAMPLE_GROUPS.slice(0, n).flat().sort();

async function control(page: Page, source = SAMPLE, groups = SAMPLE_GROUPS) {
  await seedPresentation(page, "sample", source, groups, { mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("full-view").locator("svg")).toBeAttached(); // the full diagram is hidden until opened
}
async function openPresentation(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 700, height: 500 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  return pres;
}

type Shape = "vertical" | "horizontal";
const shapeOf = (svg: Locator): Promise<Shape> =>
  svg.first().evaluate((el) => {
    const vb = (el as unknown as SVGSVGElement).viewBox.baseVal;
    return vb.width > vb.height ? "horizontal" : "vertical";
  });
const fullShape = (page: Page) => shapeOf(page.getByTestId("full-view").locator("svg"));
const audienceShape = (page: Page) => shapeOf(page.getByTestId("partial-view").locator("svg"));
const presShape = (pres: Page) => shapeOf(pres.locator(".present .static-diagram svg"));

/** Keys fully visible inside the control screen's "Audience sees" pane. */
const audienceKeys = (page: Page) =>
  page.getByTestId("partial-view").evaluate((root) =>
    [...new Set([...root.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey!))].sort(),
  );

const nodesInView = (p: Page, keys: string[]) =>
  p.evaluate((keys) => keys.filter((k) => k.startsWith("n:")).every((k) => {
    const r = document.querySelector(`[data-dp-key="${k}"]`)!.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
  }), keys);

test("the layout menu names the direction the diagram is written in", async ({ page }) => {
  await control(page);
  const select = page.getByLabel("Layout");
  await expect(select).toHaveValue("written");
  await expect(select.locator("option").allTextContents()).resolves.toEqual(["As written (Vertical)", "Vertical (top to bottom)", "Horizontal (left to right)"]);
});

test("the menu says Horizontal for a left-to-right diagram", async ({ page }) => {
  await control(page, "flowchart LR\n  A --> B --> C", [["n:A", "n:B", "e:L_A_B_0", "n:C", "e:L_B_C_0"]]);
  await expect(page.getByLabel("Layout").locator("option").first()).toHaveText("As written (Horizontal)");
});

test("flipping redraws both control views and the presentation window, and flips back", async ({ page }) => {
  await control(page);
  const pres = await openPresentation(page);

  expect(await fullShape(page)).toBe("vertical");
  expect(await presShape(pres)).toBe("vertical");

  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => fullShape(page)).toBe("horizontal");
  await expect.poll(() => audienceShape(page)).toBe("horizontal");
  await expect.poll(() => presShape(pres)).toBe("horizontal");

  await page.getByLabel("Layout").selectOption("written");
  await expect.poll(() => fullShape(page)).toBe("vertical");
  await expect.poll(() => presShape(pres)).toBe("vertical");

  await page.getByLabel("Layout").selectOption("vertical"); // same as written for this diagram
  await expect.poll(() => fullShape(page)).toBe("vertical");
});

test("a left-to-right diagram can be flipped to vertical", async ({ page }) => {
  await control(page, "flowchart LR\n  A --> B --> C --> D", [["n:A", "n:B", "e:L_A_B_0"], ["n:C", "n:D", "e:L_B_C_0", "e:L_C_D_0"]]);
  expect(await fullShape(page)).toBe("horizontal");
  await page.getByLabel("Layout").selectOption("vertical");
  await expect.poll(() => fullShape(page)).toBe("vertical");
});

test("the step, narration, and what is revealed survive a flip, and stepping carries on", async ({ page }) => {
  await control(page);
  const pres = await openPresentation(page);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(3));

  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => fullShape(page)).toBe("horizontal");
  await expect(page.getByTestId("step-label")).toHaveText("Step 3 of 8");
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(3));
  await expect.poll(() => audienceKeys(page)).toEqual(cumulative(3)); // the control screen's own audience pane too

  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(4));
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(3));
});

test("after a flip the presentation window moves to the newest group", async ({ page }) => {
  await control(page);
  const pres = await openPresentation(page);
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => nodesInView(pres, SAMPLE_GROUPS[3])).toBe(true);

  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => presShape(pres)).toBe("horizontal");
  await expect.poll(() => nodesInView(pres, SAMPLE_GROUPS[3]), { timeout: 8000 }).toBe(true); // node E is on screen in the new layout
});

test("zoom is kept across a flip, and a reloaded presentation window keeps the chosen layout", async ({ page }) => {
  await control(page);
  const pres = await openPresentation(page);
  const width = () => pres.locator(".present .static-diagram svg").first().evaluate((s) => Math.round(s.getBoundingClientRect().width));
  await pres.keyboard.press("+");
  await expect.poll(async () => (await pres.locator(".present .static-diagram svg").first().evaluate((s) => Math.round(s.getBoundingClientRect().width)))).toBeGreaterThan(0);
  await pres.waitForTimeout(500); // the zoom step animates for ~300 ms
  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => presShape(pres)).toBe("horizontal");
  const vbW = await pres.locator(".present .static-diagram svg").first().evaluate((s) => (s as unknown as SVGSVGElement).viewBox.baseVal.width);
  expect(Math.abs((await width()) - vbW * 1.25)).toBeLessThanOrEqual(2); // still zoomed 125%

  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  expect(await presShape(pres)).toBe("horizontal");
});

test("flipping does not change the diagram's elements, so playback is still allowed", async ({ page }) => {
  await control(page);
  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => fullShape(page)).toBe("horizontal");
  await expect(page.getByTestId("blocked")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next ▶" })).toBeEnabled();
  expect(await page.getByTestId("full-view").locator("[data-dp-key]").evaluateAll((els) => new Set(els.map((e) => (e as SVGElement).dataset.dpKey)).size)).toBe(19);
});
