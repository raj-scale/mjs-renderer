import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// The flow map (Phase 43.5): the presenter opens it from the control screen and the presentation window shows every stage of the flow
// side by side, the current one lit. Clicking a stage on the control screen goes there and closes the map.
const W = 1000, H = 700;

async function setup(page: Page, mode: "animated" | "instant" = "instant") {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", "flowchart LR\n  X --> Y", [["n:X"], ["n:Y", "e:L_X_Y_0"]], { notes: true, mode });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B --> C", [["n:A"], ["n:B", "e:L_A_B_0"], ["n:C", "e:L_B_C_0"]], { mode });
  await seedPresentation(page, "Plain", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode });
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  // host: A, B, then the page Other, then C: three stages (host, Other, host)
  json.groups.splice(2, 0, { id: "pg", name: "Other page", notes: "", elements: [], page: { name: "Other", effect: "fade", duration: 0.2 } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}

const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: W, height: H });
  return pres;
}
const toggle = (page: Page) => page.getByTestId("flow-map-toggle");
const planes = (pres: Page) => pres.getByTestId("flow-map-plane");
/** Widths of every plane on screen: each is the window wide at rest and much narrower on the map. */
const widths = (pres: Page) => pres.getByTestId("flow-map-plane").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));

test("the toggle opens a map of every stage in the presentation window, the current one lit, and closes it again", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page); await next(page); await next(page); // A, B, enter Other
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("flow-map-hint")).toBeVisible();
  await expect(planes(pres)).toHaveCount(3);
  // the camera has pulled back: all three planes are on screen and well under the window's width
  await expect.poll(async () => Math.max(...(await widths(pres)))).toBeLessThan(W * 0.6);
  await expect.poll(async () =>
    (await planes(pres).evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1; }))).every(Boolean),
  ).toBe(true);
  // the current stage (the page) is lit, and each plane says what it is and how it goes out
  await expect(planes(pres).nth(1)).toHaveAttribute("data-current", "true");
  await expect(planes(pres).nth(0)).toHaveAttribute("data-current", "false");
  await expect(pres.getByTestId("flow-map-caption")).toHaveText([/This presentation/, /Other/, /This presentation/]);
  await expect(planes(pres).nth(0)).toContainText("Next: fades");
  await expect(planes(pres).nth(2)).not.toContainText("Next:"); // the last stage goes nowhere
  // closing dives back and takes it away
  await toggle(page).click();
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("each plane shows its page, and the pages that are not current are not lit", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page); await next(page); await next(page); await next(page); // A, B, enter Other, X
  await toggle(page).click();
  await expect(planes(pres)).toHaveCount(3);
  // the host plane shows the host as it was left: A and B revealed, C not yet; the page plane shows X revealed
  const shown = (i: number) => planes(pres).nth(i).locator("[data-dp-key]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity === "1").map((e) => (e as HTMLElement).dataset.dpKey).sort());
  await expect.poll(() => shown(0)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
  await expect.poll(() => shown(1)).toEqual(["n:X"]);
});

test("stepping with the map open moves the light and does not fade or fly", async ({ page }) => {
  await setup(page, "animated");
  const pres = await openWindow(page);
  await next(page); await next(page);
  await toggle(page).click();
  await expect(planes(pres).nth(0)).toHaveAttribute("data-current", "true");
  await next(page); // enter the page
  await expect(planes(pres).nth(1)).toHaveAttribute("data-current", "true");
  await expect(pres.getByTestId("flight")).toHaveCount(0);
  await next(page); await next(page); await next(page); // X, Y, then C on the host
  await expect(planes(pres).nth(2)).toHaveAttribute("data-current", "true");
  await expect(page.getByTestId("flow-run").nth(2)).toHaveAttribute("data-current", "true");
});

test("clicking a stage in the strip goes there and closes the map; the window is on that stage", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggle(page).click();
  await expect(planes(pres)).toHaveCount(3);
  await page.getByTestId("flow-run-title").nth(1).click(); // the page's title: its entry
  await expect(page.getByTestId("step-label")).toHaveText("Step 3 of 6");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  // a single item works the same way
  await toggle(page).click();
  await expect(planes(pres)).toHaveCount(3);
  await page.locator('[data-testid="flow-item"][data-pos="6"]').click(); // C, on the host again
  await expect(page.getByTestId("step-label")).toHaveText("Step 6 of 6");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  await expect(pres.locator('.canvas [data-dp-key="n:C"]')).toHaveCSS("opacity", "1");
});

test("M opens and closes it from either window, and Esc closes it", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await page.bringToFront();
  await page.keyboard.press("m");
  await expect(planes(pres)).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  // pressed in the presentation window, the control screen opens it
  await pres.bringToFront();
  await pres.keyboard.press("m");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(planes(pres)).toHaveCount(3);
  await pres.keyboard.press("M");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
});

test("a window opened while the map is up already has it", async ({ page }) => {
  await setup(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggle(page).click();
  const pres = await openWindow(page);
  await expect(planes(pres)).toHaveCount(3);
  await expect(pres.getByTestId("flow-map")).toHaveAttribute("data-open", "true");
});

test("a presentation that is not a flow has no map, and M does nothing", async ({ page }) => {
  await setup(page);
  await page.goto("/#/control/Plain");
  await page.reload(); // a different presentation, as from the library (a hash change alone keeps the same screen mounted)
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await expect(page.getByTestId("flow-map-toggle")).toHaveCount(0);
  const pres = await openWindow(page);
  await page.bringToFront();
  await page.keyboard.press("m");
  await expect(pres.getByTestId("flow-map")).toHaveCount(0);
});

test("the map is a flat grid: every plane is the same size and the rows and columns line up", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggle(page).click();
  await expect(planes(pres)).toHaveCount(3);
  await expect.poll(async () => Math.max(...(await widths(pres)))).toBeLessThan(W * 0.6);
  await page.waitForTimeout(900); // the camera has come to rest
  const r = await planes(pres).evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; }));
  for (const p of r) {
    expect(p.w).toBeCloseTo(r[0].w, 0);
    expect(p.h).toBeCloseTo(r[0].h, 0);
  }
  expect(r[0].t).toBeCloseTo(r[1].t, 0); // first row
  expect(r[0].l).toBeCloseTo(r[2].l, 0); // first column
});

test("the map also shows on the presenter screen, where a right click offers Highlight and Expand to full screen", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page);
  await toggle(page).click();
  const mine = page.locator(".control .flowmap-plane");
  await expect(mine).toHaveCount(3);
  await expect(planes(pres)).toHaveCount(3);
  // Highlight: the page is framed on both screens; the menu offers to remove it afterwards
  await mine.nth(2).click({ button: "right", force: true });
  await page.getByRole("menuitem", { name: "Highlight" }).click();
  await expect(mine.nth(2)).toHaveAttribute("data-highlighted", "true");
  await expect(planes(pres).nth(2)).toHaveAttribute("data-highlighted", "true");
  await mine.nth(2).click({ button: "right", force: true });
  await expect(page.getByRole("menuitem", { name: "Remove highlight" })).toBeVisible();
  // Expand to full screen: goes to that page and closes the map on both screens
  await page.getByRole("menuitem", { name: "Expand to full screen" }).click();
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await expect(page.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await expect(page.getByTestId("step-label")).toHaveText("Step 6 of 6");
});

test("the pictures on the map's pages are centred in their page, not pinned to the left", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page);
  await toggle(page).click();
  await expect(planes(pres)).toHaveCount(3);
  await expect.poll(async () => Math.max(...(await widths(pres)))).toBeLessThan(W * 0.6);
  const offsets = await planes(pres).evaluateAll((els) =>
    els.map((p) => {
      const pr = p.getBoundingClientRect();
      const nodes = [...p.querySelectorAll<SVGGraphicsElement>("[data-dp-key]")].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0);
      const left = Math.min(...nodes.map((r) => r.left)), right = Math.max(...nodes.map((r) => r.right));
      return Math.abs((left + right) / 2 - (pr.left + pr.right) / 2) / pr.width;
    }),
  );
  for (const o of offsets) expect(o).toBeLessThan(0.08); // the picture's middle is within 8% of the page's middle
});

test("pulling a page's corner on the presenter screen enlarges it and the others shrink; Shrink to original puts them all back", async ({ page }) => {
  await setup(page);
  await next(page);
  await toggle(page).click();
  const mine = page.locator(".control .flowmap-plane");
  await expect(mine).toHaveCount(3);
  await page.waitForTimeout(1000);
  const sizes = () => mine.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  const before = await sizes();
  const handle = mine.nth(0).getByTestId("flow-map-handle");
  const hb = (await handle.boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(hb.x + hb.width / 2 + k * 25, hb.y + hb.height / 2 + k * 12); await page.waitForTimeout(40); }
  await page.mouse.up();
  await page.waitForTimeout(700);
  const after = await sizes();
  expect(after[0]).toBeGreaterThan(before[0] * 1.3);
  expect(after[1]).toBeLessThan(before[1]);
  expect(after[2]).toBeLessThan(before[2]);
  await mine.nth(0).click({ button: "right", force: true });
  await page.getByRole("menuitem", { name: "Shrink to original" }).click();
  await page.waitForTimeout(900);
  const back = await sizes();
  back.forEach((w, i) => expect(Math.abs(w - before[i])).toBeLessThanOrEqual(2));
  await mine.nth(0).click({ button: "right", force: true });
  await expect(page.getByRole("menuitem", { name: "Shrink to original" })).toHaveCount(0);
});

test("a page enlarged on the presenter screen is enlarged in the presentation window too, and shrinks back there", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page);
  await toggle(page).click();
  const mine = page.locator(".control .flowmap-plane");
  await expect(planes(pres)).toHaveCount(3);
  await page.waitForTimeout(1000);
  const before = await widths(pres);
  const hb = (await mine.nth(0).getByTestId("flow-map-handle").boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(hb.x + hb.width / 2 + k * 25, hb.y + hb.height / 2 + k * 12); await page.waitForTimeout(40); }
  await page.mouse.up();
  await expect.poll(async () => (await widths(pres))[0]).toBeGreaterThan(before[0] * 1.1);
  await expect.poll(async () => (await widths(pres))[1]).toBeLessThan(before[1]);
  await mine.nth(0).click({ button: "right", force: true });
  await page.getByRole("menuitem", { name: "Shrink to original" }).click();
  await expect.poll(async () => Math.abs((await widths(pres))[0] - before[0])).toBeLessThanOrEqual(2);
});

test("clicking a page on the presenter's map gives it the focus; Next and Previous then step inside it, and a page remembers where it was left", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  await next(page); await next(page); // on A, then B
  const label = page.getByTestId("step-label");
  const atB = await label.textContent();
  await toggle(page).click();
  const mine = page.locator(".control .flowmap-plane");
  await expect(mine).toHaveCount(3);
  await mine.nth(1).click({ force: true }); // the page "Other"
  await expect(mine.nth(1)).toHaveAttribute("data-current", "true");
  await expect(planes(pres).nth(1)).toHaveAttribute("data-current", "true");
  expect(await label.textContent()).not.toBe(atB);
  await next(page); // steps inside the page: it keeps the focus
  await expect(mine.nth(1)).toHaveAttribute("data-current", "true");
  const inOther = await label.textContent();
  await mine.nth(0).click({ force: true }); // back to the host: where it was left (B)
  await expect(label).toHaveText(atB!);
  await expect(mine.nth(0)).toHaveAttribute("data-current", "true");
  await mine.nth(1).click({ force: true }); // and the page again: where it was left
  await expect(label).toHaveText(inOther!);
  // [ and ] change the page too
  await page.keyboard.press("[");
  await expect(mine.nth(0)).toHaveAttribute("data-current", "true");
  await page.waitForTimeout(800);
  await page.keyboard.press("]");
  await expect(mine.nth(1)).toHaveAttribute("data-current", "true");
});
