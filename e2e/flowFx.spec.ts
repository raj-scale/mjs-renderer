import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// The glow (Phase 43.6): glowing connectors with pulses on the flow map, and a ring when a page is entered. A WebGL layer, loaded only when
// the presenter switches it on, drawn with the same camera as the CSS planes, and absent (the map just works) without WebGL.
const W = 1000, H = 700;

async function setup(page: Page, mode: "animated" | "instant" = "instant") {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", "flowchart LR\n  X --> Y", [["n:X"], ["n:Y", "e:L_X_Y_0"]], { mode });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B --> C", [["n:A"], ["n:B", "e:L_A_B_0"], ["n:C", "e:L_B_C_0"]], { mode });
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  json.transitionOut = { effect: "fly" };
  json.groups.splice(2, 0, { id: "pg", name: "Other page", notes: "", elements: [], page: { name: "Other", effect: "fade", duration: 0.6 } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}
const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
const glow = (page: Page) => page.getByTestId("flow-glow");
const toggleMap = (page: Page) => page.getByTestId("flow-map-toggle");
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: W, height: H });
  return pres;
}
const fxCanvas = (pres: Page) => pres.locator('.flowmap canvas.flowfx[data-fx="ready"]');
const hasWebGL = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2") || !!document.createElement("canvas").getContext("webgl"));

test("the glow is off by default: opening the map loads no 3D library and draws no layer", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  const requested: string[] = [];
  pres.on("request", (r) => { if (/three|flowFx/i.test(r.url())) requested.push(r.url()); });
  await expect(glow(page)).not.toBeChecked();
  await toggleMap(page).click();
  await expect(pres.getByTestId("flow-map-plane")).toHaveCount(3);
  await pres.waitForTimeout(1200);
  await expect(pres.locator("canvas.flowfx")).toHaveCount(0);
  expect(requested).toEqual([]);
});

test("with the glow on the layer loads, and its connector ends stay exactly on the planes' edges through the whole camera move", async ({ page }) => {
  await setup(page);
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  await glow(page).check();
  const pres = await openWindow(page);
  const requested: string[] = [];
  pres.on("request", (r) => { if (/three|flowFx/i.test(r.url())) requested.push(r.url()); });
  await toggleMap(page).click();
  await expect(fxCanvas(pres)).toHaveCount(1, { timeout: 15000 });
  await pres.waitForTimeout(1000); // the opening move is over, wherever the layer happened to load in it
  // sampled every frame while the camera dives back into the current stage (closing the map is a move that is always there to sample):
  // compare the WebGL ends with the CSS planes' edge midpoints in the same frame
  const sampling = pres.evaluate(
    () =>
      new Promise<{ worst: number; frames: number; widths: number[] }>((resolve) => {
        let worst = 0, frames = 0;
        const widths: number[] = [];
        const t0 = performance.now();
        const tick = () => {
          const c = document.querySelector<HTMLCanvasElement>("canvas.flowfx");
          const planes = [...document.querySelectorAll('[data-testid="flow-map-plane"]')];
          if (c?.dataset.endpoints && planes.length === 3) {
            const ends = JSON.parse(c.dataset.endpoints) as number[][][];
            const r = planes.map((e) => e.getBoundingClientRect());
            const mid = (b: DOMRect, side: "l" | "r") => [side === "r" ? b.right : b.left, (b.top + b.bottom) / 2];
            const want = [[mid(r[0], "r"), mid(r[1], "l")], [mid(r[1], "l"), mid(r[2], "r")]];
            for (let i = 0; i < want.length; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) worst = Math.max(worst, Math.abs(ends[i][j][k] - want[i][j][k]));
            widths.push(r[0].width);
            frames++;
          }
          if (performance.now() - t0 < 4000 && !(frames > 5 && !document.querySelector('[data-testid="flow-map"]'))) requestAnimationFrame(tick);
          else resolve({ worst, frames, widths });
        };
        tick();
      }),
  );
  await page.waitForTimeout(100);
  await toggleMap(page).click(); // close the map: the camera dives back
  const samples = await sampling;
  expect(samples.frames).toBeGreaterThan(15);
  expect(Math.max(...samples.widths) - Math.min(...samples.widths)).toBeGreaterThan(300); // the camera really moved while sampled
  expect(samples.worst).toBeLessThan(1.5); // pixels
  expect(requested.length).toBeGreaterThan(0); // the library was fetched, and only now
});

test("the layer really draws: the connector glows between two planes and the rest of the canvas is clear", async ({ page }) => {
  await setup(page);
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  await glow(page).check();
  const pres = await openWindow(page);
  await toggleMap(page).click();
  await expect(fxCanvas(pres)).toHaveCount(1, { timeout: 15000 });
  await pres.waitForTimeout(1200); // at rest
  const px = await pres.evaluate(async () => {
    const c = document.querySelector<HTMLCanvasElement>("canvas.flowfx")!;
    const img = new Image();
    img.src = c.toDataURL();
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const k = JSON.parse(c.dataset.endpoints!) as number[][][];
    const sx = img.width / innerWidth, sy = img.height / innerHeight;
    const at = (x: number, y: number) => ctx.getImageData(Math.round(x * sx), Math.round(y * sy), 1, 1).data[3];
    const midX = (k[0][0][0] + k[0][1][0]) / 2, midY = (k[0][0][1] + k[0][1][1]) / 2;
    // the core line is a few pixels wide: look in a small box round the middle of the first connector
    let best = 0;
    for (let dx = -8; dx <= 8; dx++) for (let dy = -4; dy <= 4; dy++) best = Math.max(best, at(midX + dx, midY + dy));
    return { onLine: best, corner: at(3, 3), w: img.width, h: img.height };
  });
  expect(px.onLine).toBeGreaterThan(60);
  expect(px.corner).toBe(0);
});

test("without WebGL the map still works and nothing breaks", async ({ page }) => {
  await setup(page);
  await glow(page).check();
  const [pres] = await Promise.all([
    page.context().waitForEvent("page", async (p) => { await p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = function () { return null; } as never; }); return true; }),
    page.getByRole("button", { name: /Open presentation window/ }).click(),
  ]);
  const errors: string[] = [];
  pres.on("pageerror", (e) => errors.push(e.message));
  await pres.setViewportSize({ width: W, height: H });
  await pres.reload(); // the init script is in place from the start
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggleMap(page).click();
  await expect(pres.getByTestId("flow-map-plane")).toHaveCount(3, { timeout: 8000 });
  await pres.waitForTimeout(1500);
  await expect(pres.locator("canvas.flowfx")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a ring spreads when a page is entered by a fly, only with the glow on", async ({ page }) => {
  await setup(page, "animated");
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  await glow(page).check();
  const pres = await openWindow(page);
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  await next(page); // enter Other by a fly
  await pres.waitForSelector('[data-testid="entry-pulse"] canvas.flowfx', { state: "attached", timeout: 15000 });
  await expect(pres.getByTestId("entry-pulse")).toHaveCount(0, { timeout: 5000 }); // and it goes by itself
  // with the glow off there is none
  await glow(page).uncheck();
  await page.getByRole("button", { name: /Prev/ }).click(); // fly back
  await pres.waitForTimeout(3500);
  await expect(pres.getByTestId("entry-pulse")).toHaveCount(0);
});

test("a jump from the map to another stage gets the ring; a jump inside the same stage does not", async ({ page }) => {
  await setup(page);
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  await glow(page).check();
  const pres = await openWindow(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggleMap(page).click();
  await expect(pres.getByTestId("flow-map-plane")).toHaveCount(3);
  await page.locator('[data-testid="flow-item"][data-pos="1"]').click(); // another group of the same stage (the host)
  await expect(pres.getByTestId("flow-map")).toHaveCount(0, { timeout: 4000 });
  await pres.waitForTimeout(800);
  await expect(pres.getByTestId("entry-pulse")).toHaveCount(0);
  await toggleMap(page).click();
  await expect(pres.getByTestId("flow-map-plane")).toHaveCount(3);
  await page.getByTestId("flow-run-title").nth(1).click(); // the page: another stage
  await pres.waitForSelector('[data-testid="entry-pulse"]', { state: "attached", timeout: 15000 });
  await expect(pres.getByTestId("entry-pulse")).toHaveCount(0, { timeout: 5000 });
});

test("the setting is remembered and reaches a window opened later", async ({ page }) => {
  await setup(page);
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  await glow(page).check();
  await page.reload();
  await expect(glow(page)).toBeChecked();
  const pres = await openWindow(page);
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await toggleMap(page).click();
  await expect(fxCanvas(pres)).toHaveCount(1, { timeout: 15000 });
  await glow(page).uncheck();
  await expect(pres.locator("canvas.flowfx")).toHaveCount(0, { timeout: 4000 }); // switched off while it is up: the layer is taken away
});
