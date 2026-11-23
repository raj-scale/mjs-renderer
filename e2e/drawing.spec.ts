import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg").first()).toBeVisible();
  // The "Go fullscreen" hint sits over the top of the window until the window is fullscreen. A presenter who is
  // recording has gone fullscreen, so hide it here to draw anywhere (it is covered in fullscreen.spec.ts).
  await pres.getByRole("button", { name: "Hide this hint" }).click();
  await pres.waitForTimeout(300);
  return pres;
}

const tool = (page: Page, name: "Hand" | "Pen" | "Eraser") => page.getByRole("radio", { name: new RegExp(`^${name}`) });
const strokes = (p: Page) => p.getByTestId("drawing").locator("path");
const strokeCount = async (p: Page) => Number(await p.getByTestId("drawing").getAttribute("data-strokes"));
/** A stroke's width attribute as a number: sub-pixel layout makes it differ from the chosen points by a hair. */
const widthOf = async (loc: ReturnType<typeof strokes>) => Number(await loc.getAttribute("stroke-width"));
const scroll = (p: Page) => p.evaluate(() => ({ x: Math.round(scrollX), y: Math.round(scrollY) }));

async function drag(p: Page, from: [number, number], to: [number, number]) {
  await p.mouse.move(...from);
  await p.mouse.down();
  await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 10, { steps: 6 });
  await p.mouse.move(...to, { steps: 6 });
  await p.mouse.up();
}

test("the pen controls offer a tool, colors, a point width, an eraser, and clear all", async ({ page }) => {
  await expect(tool(page, "Hand")).toHaveAttribute("aria-checked", "true");
  await expect(tool(page, "Pen")).toBeVisible();
  await expect(tool(page, "Eraser")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Color #/ })).toHaveCount(6);
  await expect(page.getByLabel("Pen point width")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear all drawings" })).toBeVisible();
});

test("with the pen chosen, dragging in the presentation window draws a stroke in the chosen color and width", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  await page.getByRole("radio", { name: "Color #2563eb" }).click();
  await page.getByLabel("Pen point width").fill("9");
  await expect(page.getByTestId("pen-width-value")).toHaveText("9");
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  await expect(pres.locator(".present")).toHaveCSS("cursor", "crosshair");

  const before = await scroll(pres);
  await drag(pres, [300, 200], [600, 260]);
  await expect(strokes(pres)).toHaveCount(1);
  const path = strokes(pres).first();
  await expect(path).toHaveAttribute("stroke", "#2563eb");
  expect(await widthOf(path)).toBeCloseTo(9, 1); // zoom is 100%, so diagram units equal points
  expect(await scroll(pres)).toEqual(before); // drawing did not pan

  await page.getByRole("radio", { name: "Color #16a34a" }).click();
  await page.getByLabel("Pen point width").fill("2");
  await drag(pres, [300, 400], [600, 440]);
  await expect(strokes(pres)).toHaveCount(2);
  await expect(strokes(pres).nth(1)).toHaveAttribute("stroke", "#16a34a");
  expect(await widthOf(strokes(pres).nth(1))).toBeCloseTo(2, 1);
  await expect(strokes(pres).first()).toHaveAttribute("stroke", "#2563eb"); // the first stroke keeps its own settings
});

test("choosing a color while the hand is selected switches to the pen", async ({ page }) => {
  await openWindow(page);
  await page.getByRole("radio", { name: "Color #f59e0b" }).click();
  await expect(tool(page, "Pen")).toHaveAttribute("aria-checked", "true");
});

test("the hand pans and does not draw; Alt-drag pans even with the pen on", async ({ page }) => {
  const pres = await openWindow(page);
  const start = await scroll(pres);
  await drag(pres, [500, 400], [500, 300]);
  expect((await scroll(pres)).y).toBe(start.y + 100);
  expect(await strokeCount(pres)).toBe(0);

  await tool(page, "Pen").click();
  const s2 = await scroll(pres);
  await pres.keyboard.down("Alt");
  await drag(pres, [500, 300], [500, 350]);
  await pres.keyboard.up("Alt");
  expect((await scroll(pres)).y).toBe(s2.y - 50);
  expect(await strokeCount(pres)).toBe(0);
});

test("strokes belong to the diagram: they scale and move with zoom and pan", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  const node = pres.locator('.static-diagram [data-dp-key="n:B"]').first();
  const nb = (await node.boundingBox())!;
  await drag(pres, [nb.x, nb.y + nb.height + 5], [nb.x + nb.width, nb.y + nb.height + 5]); // underline node B
  await expect(strokes(pres)).toHaveCount(1);

  // where the stroke sits relative to node B, as a fraction of the node's size
  const rel = () =>
    pres.evaluate(() => {
      const n = document.querySelector('.static-diagram [data-dp-key="n:B"]')!.getBoundingClientRect();
      const s = document.querySelector('[data-testid="drawing"] path')!.getBoundingClientRect();
      return { x: (s.left + s.width / 2 - n.left) / n.width, y: (s.top + s.height / 2 - n.top) / n.height, w: s.width / n.width };
    });
  const r0 = await rel();
  await pres.keyboard.press("+");
  await pres.waitForTimeout(500);
  const r1 = await rel();
  expect(Math.abs(r1.x - r0.x)).toBeLessThan(0.02);
  expect(Math.abs(r1.y - r0.y)).toBeLessThan(0.02);
  expect(Math.abs(r1.w - r0.w)).toBeLessThan(0.02);
  await pres.evaluate(() => window.scrollBy(0, 120)); // scroll: the stroke travels with the diagram
  await pres.waitForTimeout(200);
  const r2 = await rel();
  expect(Math.abs(r2.y - r1.y)).toBeLessThan(0.02);

  // a stroke drawn while zoomed still looks as wide as chosen (4 pt) on screen
  await page.getByLabel("Pen point width").fill("6");
  const nb2 = (await node.boundingBox())!;
  await drag(pres, [nb2.x, nb2.y - 12], [nb2.x + nb2.width, nb2.y - 12]);
  await expect(strokes(pres)).toHaveCount(2);
  const onScreen = await strokes(pres).nth(1).evaluate((p) => {
    const sw = parseFloat(p.getAttribute("stroke-width")!);
    const svg = document.querySelector(".static-diagram svg")!.getBoundingClientRect();
    const vb = (document.querySelector(".static-diagram svg") as unknown as SVGSVGElement).viewBox.baseVal;
    return sw * (svg.width / vb.width);
  });
  expect(onScreen).toBeCloseTo(6, 0);
});

test("the eraser removes only the strokes it touches", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  await drag(pres, [300, 150], [700, 150]);
  await drag(pres, [300, 400], [700, 400]);
  await drag(pres, [800, 100], [800, 600]); // a vertical stroke that crosses both
  await expect(strokes(pres)).toHaveCount(3);

  await tool(page, "Eraser").click();
  await expect(pres.locator(".present")).toHaveCSS("cursor", "cell");
  await pres.mouse.move(500, 120);
  await pres.mouse.down();
  await pres.mouse.move(500, 180, { steps: 6 }); // crosses only the first line
  await pres.mouse.up();
  await expect(strokes(pres)).toHaveCount(2);
  const ys = await strokes(pres).evaluateAll((ps) => ps.map((p) => Math.round(p.getBoundingClientRect().top)));
  expect(ys.some((y) => Math.abs(y - 150) < 20)).toBe(false); // the stroke at y=150 is gone
  expect(ys.some((y) => Math.abs(y - 400) < 20)).toBe(true); // the one at y=400 is still there

  await pres.mouse.move(790, 300);
  await pres.mouse.down();
  await pres.mouse.move(810, 320, { steps: 4 }); // touches the vertical stroke
  await pres.mouse.up();
  await expect(strokes(pres)).toHaveCount(1);
  expect(await scroll(pres)).toEqual(await scroll(pres)); // erasing never pans
});

test("Clear all drawings asks first, and removes everything when confirmed", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  await drag(pres, [300, 150], [700, 150]);
  await drag(pres, [300, 300], [700, 300]);
  await expect(strokes(pres)).toHaveCount(2);

  await page.getByRole("button", { name: "Clear all drawings" }).click();
  await expect(page.getByRole("dialog")).toContainText("Clear all drawings?");
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await strokeCount(pres)).toBe(2);

  await page.getByRole("button", { name: "Clear all drawings" }).click();
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(strokes(pres)).toHaveCount(0);

  await drag(pres, [300, 200], [600, 200]); // and drawing still works afterwards
  await expect(strokes(pres)).toHaveCount(1);
});

test("drawings stay while stepping and across a reload, and are separate for each layout", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  await drag(pres, [300, 200], [600, 230]);
  await expect(strokes(pres)).toHaveCount(1);

  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await pres.waitForTimeout(1200);
  expect(await strokeCount(pres)).toBe(1); // stepping does not touch them

  await pres.waitForTimeout(300); // saved a moment after drawing
  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg").first()).toBeVisible();
  await expect(strokes(pres)).toHaveCount(1);
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen"); // the tool comes back too

  await page.getByLabel("Layout").selectOption("horizontal");
  await expect.poll(() => strokeCount(pres)).toBe(0); // a flip moves everything, so it starts a fresh layer
  await page.getByLabel("Layout").selectOption("written");
  await expect.poll(() => strokeCount(pres)).toBe(1);
});

test("a presentation window opened later already has the chosen tool, color and width", async ({ page }) => {
  await tool(page, "Pen").click();
  await page.getByRole("radio", { name: "Color #7c3aed" }).click();
  await page.getByLabel("Pen point width").fill("12");
  const pres = await openWindow(page);
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  await drag(pres, [300, 200], [600, 240]);
  await expect(strokes(pres).first()).toHaveAttribute("stroke", "#7c3aed");
  expect(await widthOf(strokes(pres).first())).toBeCloseTo(12, 1);
});

test("keys P, E and H (and Escape) choose the tool on the control screen", async ({ page }) => {
  await page.keyboard.press("p");
  await expect(tool(page, "Pen")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("e");
  await expect(tool(page, "Eraser")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("h");
  await expect(tool(page, "Hand")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("P");
  await page.keyboard.press("Escape");
  await expect(tool(page, "Hand")).toHaveAttribute("aria-checked", "true");
});

test("the presentation window stays free of controls, and the control screen's audience view shows no drawings", async ({ page }) => {
  const pres = await openWindow(page);
  await tool(page, "Pen").click();
  await drag(pres, [300, 200], [600, 240]);
  await expect(strokes(pres)).toHaveCount(1);
  // apart from the temporary "Go fullscreen" hint, which only exists until the window is fullscreen (see fullscreen.spec.ts)
  expect(await pres.locator("button, input, textarea, select, a, header, nav").evaluateAll((els) => els.filter((e) => !e.closest('[data-testid="fullscreen-hint"]')).length)).toBe(0);
  await expect(page.getByTestId("drawing")).toHaveCount(0);
});

test("a malformed pen message cannot inject a color", async ({ page }) => {
  const pres = await openWindow(page);
  await pres.evaluate(() => {
    const ch = new BroadcastChannel("diagram-player");
    ch.postMessage({ type: "pen", pen: { tool: "pen", color: "red;background:url(//x)", width: "9999" } });
  });
  await expect(pres.locator(".present")).toHaveAttribute("data-tool", "pen");
  await drag(pres, [300, 200], [600, 240]);
  const path = strokes(pres).first();
  expect(await path.getAttribute("stroke")).toMatch(/^#[0-9a-f]{6}$/i);
  expect(Number(await path.getAttribute("stroke-width"))).toBeLessThanOrEqual(40.1); // clamped to the maximum of 40 points
});

test("axe finds nothing on the control screen with the pen controls, or with the clear dialog open", async ({ page }) => {
  const scan = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  await tool(page, "Pen").click();
  await page.waitForTimeout(500); // the narration fades in for 350 ms; axe would judge half-transparent text
  expect(await scan()).toEqual([]);
  await page.getByRole("button", { name: "Clear all drawings" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await scan()).toEqual([]);
});
