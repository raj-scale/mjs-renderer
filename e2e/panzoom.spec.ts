import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation, shownKeys } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS);
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

async function open(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 700, height: 500 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  return pres;
}
const scroll = (p: Page) => p.evaluate(() => ({ x: Math.round(window.scrollX), y: Math.round(window.scrollY) }));
/** Waits until the diagram is `expected` px wide, give or take rounding. */
const expectWidth = (p: Page, expected: number) =>
  expect.poll(async () => Math.abs((await svgWidth(p)) - expected), { message: `width should be about ${Math.round(expected)}px` }).toBeLessThanOrEqual(2);

/** Ctrl + wheel as a browser sends it for a pinch or Ctrl-scroll (Playwright cannot attach modifiers to wheel input). */
const ctrlWheel = (p: Page, x: number, y: number, deltaY: number) =>
  p.evaluate(({ x, y, deltaY }) => {
    window.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, clientX: x, clientY: y, deltaY, cancelable: true, bubbles: true }));
  }, { x, y, deltaY });

const svgWidth = (p: Page) => p.evaluate(() => Math.round(document.querySelector(".present .static-diagram svg")!.getBoundingClientRect().width));

async function drag(p: Page, from: [number, number], to: [number, number]) {
  await p.mouse.move(...from);
  await p.mouse.down();
  await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await p.mouse.move(...to, { steps: 4 });
  await p.mouse.up();
}

test("dragging with the mouse pans the presentation window", async ({ page }) => {
  const pres = await open(page);
  // the diagram is centred: it fits the window sideways (nothing to pan there) and is taller than the window
  const start = await scroll(pres);
  expect(start.x).toBe(0);
  expect(start.y).toBeGreaterThan(100);
  await expect(pres.locator(".present")).toHaveCSS("cursor", "grab");

  await drag(pres, [400, 300], [300, 230]); // drag up: the diagram moves with the hand, so the view scrolls down
  expect(await scroll(pres)).toEqual({ x: 0, y: start.y + 70 });
  await drag(pres, [300, 230], [350, 260]);
  expect(await scroll(pres)).toEqual({ x: 0, y: start.y + 40 });

  await drag(pres, [100, 100], [600, 450]); // dragging far the other way stops at the top edge
  expect(await scroll(pres)).toEqual({ x: 0, y: 0 });

  // moving the mouse without the button down does nothing
  await pres.mouse.move(200, 200);
  await pres.mouse.move(100, 100);
  expect(await scroll(pres)).toEqual({ x: 0, y: 0 });

  expect(await pres.evaluate(() => !!document.fullscreenElement)).toBe(true); // the window went fullscreen by itself on the first gesture and the drag did not toggle it back out (a drag is not a double-click)
});

test("when zoomed in past the window width, dragging pans sideways too", async ({ page }) => {
  const pres = await open(page);
  for (let i = 0; i < 3; i++) await pres.keyboard.press("+");
  await expect.poll(() => svgWidth(pres)).toBeGreaterThan(700);
  await pres.waitForTimeout(500);
  const start = await scroll(pres);
  await drag(pres, [400, 300], [300, 230]);
  const after = await scroll(pres);
  expect(after.x).toBe(start.x + 100);
  expect(after.y).toBe(start.y + 70);
});

test("the grabbing cursor shows only while dragging", async ({ page }) => {
  const pres = await open(page);
  await pres.mouse.move(300, 300);
  await pres.mouse.down();
  await pres.mouse.move(280, 290);
  await expect(pres.locator(".present")).toHaveClass(/dragging/);
  await expect(pres.locator(".present")).toHaveCSS("cursor", "grabbing");
  await pres.mouse.up();
  await expect(pres.locator(".present")).not.toHaveClass(/dragging/);
});

test("the wheel (with or without Ctrl/Cmd) zooms around the pointer", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);

  await ctrlWheel(pres, 350, 250, -200);
  await expect.poll(() => svgWidth(pres)).toBeGreaterThan(w0 * 1.3);

  for (let i = 0; i < 12; i++) await ctrlWheel(pres, 350, 250, 400);
  await expectWidth(pres, w0 * 0.25); // clamps at 25%

  for (let i = 0; i < 40; i++) await ctrlWheel(pres, 350, 250, -400);
  await expectWidth(pres, w0 * 4); // clamps at 400%

  await pres.keyboard.press("0");
  await expectWidth(pres, w0);

  await pres.mouse.move(350, 250);
  await pres.mouse.wheel(0, -300); // a real, unmodified mouse wheel zooms in
  await expect.poll(() => svgWidth(pres)).toBeGreaterThan(w0 * 1.3);
  await pres.mouse.wheel(0, 600); // and back out, past the start
  await expect.poll(() => svgWidth(pres)).toBeLessThan(w0);
});

test("zooming in pulls the point under the pointer toward the window centre; zooming out keeps it fixed", async ({ page }) => {
  const pres = await open(page);
  const node = pres.locator('[data-dp-key="n:C"]').first(); // the middle of the diagram, so the zoom is not limited by a page edge
  await pres.evaluate(() => window.scrollTo(0, 300));
  const before = (await node.boundingBox())!;
  const px = before.x + before.width / 2, py = before.y + before.height / 2;
  await ctrlWheel(pres, px, py, -400); // about 2.7x
  await expect.poll(async () => (await node.boundingBox())!.width).toBeGreaterThan(before.width * 2);
  const after = (await node.boundingBox())!;
  const cx = after.x + after.width / 2, cy = after.y + after.height / 2;
  const vp = pres.viewportSize()!;
  const dist = (x: number, y: number) => Math.hypot(x - vp.width / 2, y - vp.height / 2);
  expect(dist(cx, cy)).toBeLessThan(dist(px, py) + 3); // never further from the centre than where the pointer was
  await ctrlWheel(pres, cx, cy, 400); // zooming out keeps the point under the pointer fixed
  await expect.poll(async () => (await node.boundingBox())!.width).toBeLessThan(after.width * 0.8);
  const out = (await node.boundingBox())!; // roughly: page edges can clamp the scroll
  expect(Math.abs(out.x + out.width / 2 - cx)).toBeLessThan(15);
  expect(Math.abs(out.y + out.height / 2 - cy)).toBeLessThan(15);
});

test("keys + - 0 zoom the presentation window", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);
  await pres.keyboard.press("+");
  await expectWidth(pres, w0 * 1.25);
  await pres.keyboard.press("=");
  await expectWidth(pres, w0 * 1.25 * 1.25);
  await pres.keyboard.press("-");
  await pres.keyboard.press("-");
  await pres.keyboard.press("-");
  await expectWidth(pres, w0 * 0.8);
  await pres.keyboard.press("0");
  await expectWidth(pres, w0);
});

test("control screen buttons zoom and reset the audience view", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeDisabled(); // no window yet
  const pres = await open(page);
  const w0 = await svgWidth(pres);
  const initial = await scroll(pres);
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeEnabled();

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expectWidth(pres, w0 * 1.25 * 1.25);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expectWidth(pres, w0 * 1.25);

  await pres.waitForTimeout(400); // zoom steps animate for ~300 ms
  await drag(pres, [400, 300], [300, 230]);
  expect(await scroll(pres)).not.toEqual(initial);
  await page.getByRole("button", { name: "Reset view" }).click();
  await expectWidth(pres, w0);
  await expect.poll(() => scroll(pres)).toEqual(initial); // back to the centred starting view
});

test("the zoom is kept while stepping, and the scroll only moves to bring a new group into view", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);
  await pres.keyboard.press("+");
  await expectWidth(pres, w0 * 1.25); // zoom steps animate over ~300 ms
  const zoomed = await svgWidth(pres);
  expect(zoomed).toBeGreaterThan(w0);

  // zoomed in, the window is narrower than the diagram, so the view follows the first group sideways into view
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect
    .poll(() => pres.evaluate(() => { const r = document.querySelector('[data-dp-key="n:A"]')!.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }))
    .toBe(true);

  // later groups are further down: the view follows them, but the zoom does not change
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => scroll(pres).then((s) => s.y)).toBeGreaterThan(100);
  expect(await svgWidth(pres)).toBe(zoomed);
});

test("the presentation window shows no scrollbars", async ({ page }) => {
  const pres = await open(page);
  await expect(pres.locator("html")).toHaveCSS("scrollbar-width", "none");
});

/** Records the diagram's width and the scroll position on every frame for `ms`. */
const recordView = (p: Page, ms: number) =>
  p.evaluate(
    (ms) =>
      new Promise<{ t: number; w: number; x: number; y: number }[]>((resolve) => {
        const out: { t: number; w: number; x: number; y: number }[] = [];
        const t0 = performance.now();
        const tick = () => {
          const t = performance.now() - t0;
          out.push({ t: Math.round(t), w: Math.round(document.querySelector(".present .static-diagram svg")!.getBoundingClientRect().width), x: Math.round(scrollX), y: Math.round(scrollY) });
          if (t < ms) requestAnimationFrame(tick);
          else resolve(out);
        };
        tick();
      }),
    ms,
  );

test("keyboard and button zoom steps animate; wheel zoom follows the gesture immediately", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);

  const frames = recordView(pres, 900);
  await pres.keyboard.press("+");
  const f = await frames;
  const widths = [...new Set(f.map((r) => r.w))];
  const text = f.map((r) => `${r.t}:${r.w}`).join(" ");
  expect(widths.length, `several widths between start and end. ${text}`).toBeGreaterThanOrEqual(5);
  expect(Math.abs(f.at(-1)!.w - w0 * 1.25)).toBeLessThanOrEqual(2);
  expect(f.every((r, i) => i === 0 || r.w >= f[i - 1].w), text).toBe(true); // grows steadily

  // a wheel gesture is applied at once: the very next frame already shows the new size
  await pres.waitForTimeout(400);
  const before = await svgWidth(pres);
  await ctrlWheel(pres, 350, 250, -100);
  await pres.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  expect(await svgWidth(pres)).toBeGreaterThan(before * 1.15);
});

test("pressing + quickly adds up, and Reset view eases both the zoom and the scroll back to the centred view", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);
  const initial = await scroll(pres);
  for (let i = 0; i < 3; i++) await pres.keyboard.press("+"); // quick presses add to the goal
  await expectWidth(pres, w0 * 1.25 * 1.25 * 1.25);
  await pres.waitForTimeout(400);
  await drag(pres, [400, 300], [300, 230]);
  const before = await scroll(pres);
  expect(before.x).toBeGreaterThan(0);

  const frames = recordView(pres, 1200);
  await page.getByRole("button", { name: "Reset view" }).click();
  const f = await frames;
  const text = f.map((r) => `${r.t}:${r.w}/${r.x},${r.y}`).join(" ");
  expect(new Set(f.map((r) => r.w)).size, text).toBeGreaterThanOrEqual(5);
  expect(new Set(f.map((r) => r.x)).size, text).toBeGreaterThanOrEqual(4);
  expect(Math.abs(f.at(-1)!.w - w0), text).toBeLessThanOrEqual(2);
  expect({ x: f.at(-1)!.x, y: f.at(-1)!.y }, text).toEqual(initial);
});

test("starting a drag or using the wheel stops a zoom animation where it is", async ({ page }) => {
  const pres = await open(page);
  const w0 = await svgWidth(pres);
  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  await pres.keyboard.press("+"); // goal is 1.95x
  await pres.waitForFunction((w0) => document.querySelector(".present .static-diagram svg")!.getBoundingClientRect().width > w0 * 1.1, w0);
  await pres.mouse.move(300, 300);
  await pres.mouse.down();
  const at = await svgWidth(pres);
  await pres.waitForTimeout(600);
  await pres.mouse.up();
  const end = await svgWidth(pres);
  expect(Math.abs(end - at), `stopped at ${at}, ended ${end}`).toBeLessThanOrEqual(2);
  expect(end).toBeLessThan(w0 * 1.25 * 1.25 * 1.25 - 5); // never reached the goal
  // and a later zoom starts from where it stopped, not from the old goal
  await pres.keyboard.press("0");
  await expectWidth(pres, w0);
});
