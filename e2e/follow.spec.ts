import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

async function present(page: Page, mode: "animated" | "instant", stepsBeforeOpen = 0) {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { mode });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  for (let i = 0; i < stepsBeforeOpen; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 700, height: 500 }); // smaller than the sample diagram, so groups fall outside
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  return pres;
}

const scroll = (p: Page) => p.evaluate(() => ({ x: Math.round(window.scrollX), y: Math.round(window.scrollY) }));

/** True when every node (not edge) of the group is fully inside the window. */
const nodesInView = (p: Page, step: number) =>
  p.evaluate((keys) => {
    const w = window.innerWidth, h = window.innerHeight;
    return keys.filter((k) => k.startsWith("n:")).every((k) => {
      const r = document.querySelector(`[data-dp-key="${k}"]`)!.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h;
    });
  }, SAMPLE_GROUPS[step - 1]);

/** True when the group's first node is fully inside the window. Used when zoomed in so far that a whole group cannot fit. */
const firstNodeInView = (p: Page, step: number) =>
  p.evaluate((keys) => {
    const k = keys.find((x) => x.startsWith("n:"));
    if (!k) return true; // an edge-only group has no node to check
    const r = document.querySelector(`[data-dp-key="${k}"]`)!.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
  }, SAMPLE_GROUPS[step - 1]);

/** Records [milliseconds since start, scrollY] on every frame for `ms`. Start it before the action that should scroll. */
const recordScroll = (p: Page, ms: number) =>
  p.evaluate(
    (ms) =>
      new Promise<[number, number][]>((resolve) => {
        const out: [number, number][] = [];
        const t0 = performance.now();
        const tick = () => {
          const t = performance.now() - t0;
          out.push([Math.round(t), Math.round(window.scrollY)]);
          if (t < ms) requestAnimationFrame(tick);
          else resolve(out);
        };
        tick();
      }),
    ms,
  );

/** How a recorded movement went: when it started and settled, how many distinct positions it passed through, and whether it only moved forward. */
function describeGlide(frames: [number, number][]) {
  const start = frames[0][1];
  const end = frames.at(-1)![1];
  const startedAt = frames.find(([, y]) => y !== start)?.[0] ?? 0;
  const settledAt = frames.find(([t, y]) => y === end && frames.filter(([t2]) => t2 >= t).every(([, y2]) => y2 === end))?.[0] ?? 0;
  const between = new Set(frames.map(([, y]) => y).filter((y) => y !== start && y !== end)).size;
  const monotonic = frames.every(([, y], i) => i === 0 || y >= frames[i - 1][1]);
  return { start, end, startedAt, settledAt, between, monotonic };
}

for (const mode of ["animated", "instant"] as const) {
  test(`${mode}: the newest group's nodes are always brought into view, going forward and back`, async ({ page }) => {
    const pres = await present(page, mode);
    for (let n = 1; n <= 8; n++) {
      await page.getByRole("button", { name: "Next ▶" }).click();
      await expect.poll(() => nodesInView(pres, n), { message: `step ${n}`, timeout: 8000 }).toBe(true);
    }
    expect((await scroll(pres)).y).toBeGreaterThan(300); // the diagram is taller than the window, so it did scroll
    for (let n = 7; n >= 1; n--) {
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => nodesInView(pres, n), { message: `back to step ${n}`, timeout: 8000 }).toBe(true);
    }
  });
}

test("nothing moves when the new group is already in view", async ({ page }) => {
  const pres = await present(page, "animated");
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => nodesInView(pres, 6)).toBe(true);
  await pres.waitForTimeout(1400); // let the glide to group 6 finish
  const settled = await scroll(pres);
  // group 7's nodes sit right beside group 6's, so they are already on screen
  expect(await nodesInView(pres, 7)).toBe(true);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await pres.waitForTimeout(900);
  expect(await scroll(pres)).toEqual(settled);
});

for (const mode of ["animated", "instant"] as const) {
  // The reveal style only controls the fade. Moving the view is always a glide.
  test(`${mode}: the view glides to the new group, taking a visible time and easing in and out`, async ({ page }) => {
    const pres = await present(page, mode);
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Next ▶" }).click();
    await expect.poll(() => nodesInView(pres, 5)).toBe(true);
    await pres.waitForTimeout(1300);
    await pres.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" }));

    const frames = recordScroll(pres, 2000);
    await page.getByRole("button", { name: "Next ▶" }).click(); // group 6 is lower down
    const ys = await frames;
    const g = describeGlide(ys);
    const text = ys.map(([t, y]) => `${t}:${y}`).join(" ");
    expect(g.end, text).toBeGreaterThan(300);
    expect(g.monotonic, text).toBe(true);
    expect(g.between, `several in-between positions, not a jump. ${text}`).toBeGreaterThanOrEqual(12);
    expect(g.settledAt - g.startedAt, `duration ${g.settledAt - g.startedAt}ms. ${text}`).toBeGreaterThanOrEqual(400);
    expect(g.settledAt - g.startedAt, text).toBeLessThanOrEqual(1500);

    // eased: the first tenth of the time covers little distance, the middle covers a lot, the last tenth little again
    const t0 = g.startedAt, dur = g.settledAt - g.startedAt;
    const at = (frac: number) => ys.find(([t]) => t >= t0 + dur * frac)![1];
    expect(at(0.1) - g.start, text).toBeLessThan((g.end - g.start) * 0.08);
    expect(at(0.6) - at(0.4), text).toBeGreaterThan((g.end - g.start) * 0.2);
    expect(g.end - at(0.9), text).toBeLessThan((g.end - g.start) * 0.08);
  });
}

test("stepping quickly retargets the glide and still ends with the newest group in view", async ({ page }) => {
  const pres = await present(page, "animated");
  for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Next ▶" }).click(); // no waiting between steps
  await expect.poll(() => nodesInView(pres, 8), { timeout: 8000 }).toBe(true);
  const settled = (await scroll(pres)).y;
  await pres.waitForTimeout(800);
  expect((await scroll(pres)).y).toBe(settled); // came to rest, nothing still sliding
});

test("going back quickly also ends with that step's group in view", async ({ page }) => {
  const pres = await present(page, "animated");
  for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => nodesInView(pres, 8), { timeout: 8000 }).toBe(true);
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  await expect.poll(() => nodesInView(pres, 2), { timeout: 8000 }).toBe(true);
});

test("opening the window part-way through resumes with the current group in view", async ({ page }) => {
  const pres = await present(page, "animated", 6);
  await expect.poll(() => nodesInView(pres, 6)).toBe(true);
});

test("works while zoomed in (a group that cannot fit shows its first node)", async ({ page }) => {
  const pres = await present(page, "instant");
  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  for (let n = 1; n <= 6; n++) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    // at about 2x zoom a group's nodes can be taller than the window; its first node must still be in view
    await expect.poll(() => firstNodeInView(pres, n), { message: `zoomed, step ${n}`, timeout: 8000 }).toBe(true);
  }
});

test("grabbing the window cancels a glide that is still running", async ({ page }) => {
  const pres = await present(page, "animated");
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => nodesInView(pres, 5)).toBe(true);
  await pres.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" }));
  await page.getByRole("button", { name: "Next ▶" }).click();
  await pres.waitForFunction(() => window.scrollY > 40);
  await pres.mouse.move(300, 300);
  await pres.mouse.down();
  await pres.waitForTimeout(100);
  const at = (await scroll(pres)).y;
  await pres.waitForTimeout(700);
  await pres.mouse.up();
  const end = (await scroll(pres)).y;
  expect(Math.abs(end - at), `grabbed at ${at}, ended at ${end}`).toBeLessThanOrEqual(2); // stayed where the user grabbed it
});
