import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, SAMPLE, SAMPLE_GROUPS, seedPresentation } from "./helpers";

// The depth view (Phase 45): the diagram as layers in 3D, drawn with Three.js, with the camera following the newest group and the layers away
// from the focus blurred. Off until the presenter picks it, and the flat diagram stays where there is no WebGL.
const hasWebGL = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));

async function setup(page: Page) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Deep", SAMPLE, SAMPLE_GROUPS, { mode: "animated" });
  await page.goto("/#/control/Deep");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  return pres;
}
const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
interface State { step: number; moving: boolean; pos: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; lods: number[]; opacity: number[] }
/** The scene's state once the camera and fades have stopped. */
async function settled(pres: Page, step: number): Promise<State> {
  const loc = pres.locator("canvas.depthview");
  await expect
    .poll(async () => {
      const st = JSON.parse((await loc.getAttribute("data-depth-state")) ?? '{"moving":true,"step":-1}');
      return st.step === step && !st.moving;
    }, { timeout: 15000 })
    .toBe(true);
  return JSON.parse((await loc.getAttribute("data-depth-state"))!);
}

test("the flat view is the default: no depth overlay and no 3D library requested", async ({ page }) => {
  await setup(page);
  const pres = await openWindow(page);
  const requested: string[] = [];
  pres.on("request", (r) => { if (/depthView|three/i.test(r.url())) requested.push(r.url()); });
  await next(page);
  await expect(pres.getByTestId("depth-overlay")).toHaveCount(0);
  await expect(pres.locator(".present .canvas")).toBeVisible();
  expect(requested).toEqual([]);
});

test("the depth view draws one layer per group, follows the newest group and blurs the others", async ({ page }) => {
  await setup(page);
  test.skip(!(await hasWebGL(page)), "this browser has no WebGL");
  const pres = await openWindow(page);
  await page.getByTestId("depth-select").selectOption("depth");
  await expect(pres.locator('canvas.depthview[data-depth="ready"]')).toHaveCount(1, { timeout: 20000 });
  await expect(pres.locator(".present.depth-on")).toHaveCount(1);
  const n = SAMPLE_GROUPS.length;

  const s0 = await settled(pres, 0);
  expect(s0.step).toBe(0);
  expect(s0.opacity.length).toBe(n + 1);
  expect(s0.opacity.every((o) => o === 0)).toBe(true); // nothing revealed yet

  await next(page);
  const s1 = await settled(pres, 1);
  expect(s1.step).toBe(1);
  expect(s1.opacity[1]).toBe(1);
  expect(s1.opacity[2]).toBe(0);

  for (let i = 0; i < 3; i++) await next(page);
  const s4 = await settled(pres, 4);
  expect(s4.step).toBe(4);
  expect(s4.opacity.slice(1, 5)).toEqual([1, 1, 1, 1]);
  expect(s4.opacity[5]).toBe(0);
  // the newest layer is the focus: sharp, with the older ones blurrier the older they are
  expect(s4.lods[4]).toBeLessThan(0.05);
  expect(s4.lods[3]).toBeGreaterThan(s4.lods[4]!);
  expect(s4.lods[1]).toBeGreaterThan(s4.lods[3]!);
  // the camera went up the stack, in front of the newest layer
  expect(s4.target.z).toBeGreaterThan(s1.target.z);
  expect(s4.pos.z).toBeGreaterThan(s4.target.z);

  // something is drawn: the canvas is not empty
  const ink = await pres.evaluate(() => {
    const c = document.querySelector("canvas.depthview") as HTMLCanvasElement;
    const t = document.createElement("canvas");
    t.width = c.width; t.height = c.height;
    const x = t.getContext("2d")!;
    x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let k = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) k++;
    return k;
  });
  expect(ink).toBeGreaterThan(2000);

  // going back removes the layers again
  await page.getByRole("button", { name: /Previous/ }).click();
  await page.getByRole("button", { name: /Previous/ }).click();
  const s2 = await settled(pres, 2);
  expect(s2.step).toBe(2);
  expect(s2.opacity.slice(3)).toEqual(new Array(n - 2).fill(0));

  // switching back to flat puts the flat diagram back
  await page.getByTestId("depth-select").selectOption("flat");
  await expect(pres.getByTestId("depth-overlay")).toHaveCount(0);
  await expect(pres.locator(".present .canvas")).toBeVisible();
});

test("without WebGL the depth view quietly leaves the flat diagram on screen", async ({ page }) => {
  await page.context().addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...a: unknown[]) {
      return /webgl/i.test(kind) ? null : (get as (...x: unknown[]) => unknown).call(this, kind, ...a);
    } as never;
  });
  await setup(page);
  const pres = await openWindow(page);
  await page.getByTestId("depth-select").selectOption("depth");
  await next(page);
  await pres.waitForTimeout(1500);
  await expect(pres.locator("canvas.depthview")).toHaveCount(0);
  await expect(pres.locator(".present.depth-on")).toHaveCount(0);
  await expect(pres.locator(".present .canvas")).toBeVisible();
});

// ---- Phase 46: props, pen, zoom and packets ----
import { writeOnDisk } from "./helpers";
const colorPixels = (pres: Page, rgb: [number, number, number]) =>
  pres.evaluate(([r, g, b]) => {
    const c = document.querySelector("canvas.depthview") as HTMLCanvasElement;
    const t = document.createElement("canvas");
    t.width = c.width; t.height = c.height;
    const x = t.getContext("2d")!;
    x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let k = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && Math.abs(d[i]! - r!) < 40 && Math.abs(d[i + 1]! - g!) < 40 && Math.abs(d[i + 2]! - b!) < 40) k++;
    return k;
  }, rgb);

async function depthSetup(page: Page, withProps = false) {
  await setup(page);
  if (withProps) {
    const json = JSON.parse(await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
      return (await (await dir.getFileHandle("Deep.json")).getFile()).text();
    }));
    json.props = [{ id: "note", kind: "text", text: "HELLO DEPTH", x: 20, y: 20, fontSize: 70, color: "#dc2626", bold: true }];
    json.groups[0].props = ["note"];
    await writeOnDisk(page, "Deep.json", JSON.stringify(json));
    await page.goto("/#/control/Deep");
    await page.reload();
    await expect(page.getByTestId("step-label")).toHaveText("Not started");
  }
  const pres = await openWindow(page);
  await page.getByTestId("depth-select").selectOption("depth");
  await expect(pres.locator('canvas.depthview[data-depth="ready"]')).toHaveCount(1, { timeout: 20000 });
  return pres;
}

test("props are drawn into the depth view, on a plane in front of the newest layer", async ({ page }) => {
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  const pres = await depthSetup(page, true);
  await next(page);
  await expect.poll(async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}").props, { timeout: 15000 }).toBe(true);
  await settled(pres, 1);
  expect(await colorPixels(pres, [0xdc, 0x26, 0x26])).toBeGreaterThan(300); // the red text
});

test("the pen draws into the depth view through the camera, and the strokes survive switching back to flat", async ({ page }) => {
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  const pres = await depthSetup(page);
  await next(page);
  await settled(pres, 1);
  await page.getByRole("radio", { name: /^Pen/ }).click();
  await page.getByRole("radio", { name: "Color #2563eb" }).click();
  await page.getByLabel("Pen point width").fill("12");
  await pres.waitForTimeout(300);
  await pres.evaluate(() => {
    const fire = (type: string, x: number, y: number) => window.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, pointerId: 1 }));
    fire("pointerdown", 300, 250);
    for (let i = 1; i <= 12; i++) fire("pointermove", 300 + i * 30, 250 + Math.sin(i / 2) * 40);
    fire("pointerup", 660, 250);
  });
  await expect.poll(async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}").strokes, { timeout: 10000 }).toBe(1);
  expect(await colorPixels(pres, [0x25, 0x63, 0xeb])).toBeGreaterThan(400);
  await page.getByTestId("depth-select").selectOption("flat");
  await expect(pres.getByTestId("drawing").locator("path")).toHaveCount(1);
});

test("zoom moves the camera nearer", async ({ page }) => {
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  const pres = await depthSetup(page);
  await next(page);
  const a = await settled(pres, 1);
  await pres.keyboard.press("+");
  await expect.poll(async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}").zoom).toBeGreaterThan(1);
  const b = await settled(pres, 1);
  expect(b.pos.z - b.target.z).toBeLessThan(a.pos.z - a.target.z);
});

test("packets run along the revealed connectors when switched on, and more of them as the diagram grows", async ({ page }) => {
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  const pres = await depthSetup(page);
  const count = async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}").packets as number;
  await next(page);
  await settled(pres, 1);
  expect(await count()).toBe(0); // off by default
  await page.getByTestId("packets").check();
  await expect.poll(count, { timeout: 10000 }).toBeGreaterThan(0);
  const one = await count();
  await next(page);
  await next(page);
  await settled(pres, 3);
  expect(await count()).toBeGreaterThan(one);
  expect(await colorPixels(pres, [0x25, 0x63, 0xeb])).toBeGreaterThan(20); // the newest group's packets are blue
  await page.getByTestId("packets").uncheck();
  await expect.poll(count).toBe(0);
});

// ---- Phase 48: packets that carry meaning ----
test("traffic settings make the packets mean something: a pile waits in front of the slow database, some fail, and a legend says which is which", async ({ page }) => {
  test.setTimeout(120000);
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const fs = await import("node:fs");
  await writeOnDisk(page, "request-traffic.mmd", fs.readFileSync("samples/request-traffic.mmd", "utf8"));
  await writeOnDisk(page, "request-traffic.json", fs.readFileSync("samples/request-traffic.json", "utf8"));
  await page.goto("/#/control/request-traffic");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  await page.getByTestId("depth-select").selectOption("depth");
  await page.getByTestId("packets").check();
  await expect(pres.locator('canvas.depthview[data-depth="ready"]')).toHaveCount(1, { timeout: 20000 });
  await expect(pres.getByTestId("depth-legend")).toBeVisible();
  const moods = async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}").moods as { moving: number; waiting: number; failed: number };
  for (let i = 0; i < 4; i++) await next(page); // up to the database
  await expect.poll(async () => (await moods()).waiting, { timeout: 30000 }).toBeGreaterThan(3); // the pile builds
  const first = (await moods()).waiting;
  await expect.poll(async () => (await moods()).waiting, { timeout: 30000 }).toBeGreaterThan(first);
  await next(page); // the flaky payment service
  await expect.poll(async () => (await moods()).failed, { timeout: 15000 }).toBeGreaterThan(0);
  expect((await moods()).waiting).toBeGreaterThan(0); // the earlier pile is still there
});

// ---- highlights and animated arrows carry over to the depth view ----
test("a highlight glows and an animated arrow runs in the depth view", async ({ page }) => {
  test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "no WebGL");
  const pres = await depthSetup(page);
  const state = async () => JSON.parse((await pres.locator("canvas.depthview").getAttribute("data-depth-state")) ?? "{}");
  await next(page);
  await next(page);
  await settled(pres, 2);
  expect((await state()).glow).toBe(false);
  expect((await state()).flowMarks).toBe(0);
  const node = page.getByTestId("partial-view").locator('[data-dp-key^="n:"]').first();
  await node.click();
  await page.getByRole("menuitem", { name: "Highlight", exact: true }).click();
  await expect.poll(async () => (await state()).glow, { timeout: 10000 }).toBe(true);
  const key = await page.getByTestId("partial-view").evaluate((root) => [...root.querySelectorAll<SVGElement>('path[data-dp-key^="e:"]')].find((e) => getComputedStyle(e).opacity === "1")!.getAttribute("data-dp-key")!);
  await page.getByTestId("partial-view").locator(`[data-hit-for="${key}"], path[data-dp-key="${key}"]`).first().click({ force: true });
  await page.getByRole("menuitem", { name: "Animate ▸" }).click();
  await page.getByRole("menuitem", { name: "Dots" }).click();
  await expect.poll(async () => (await state()).flowMarks, { timeout: 10000 }).toBeGreaterThan(0);
});
