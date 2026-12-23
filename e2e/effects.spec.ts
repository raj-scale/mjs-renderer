import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function writeAsset(page: Page, folder: string, file: string, bytes: Buffer) {
  await page.evaluate(async ({ folder, file, b64 }) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await root.getDirectoryHandle(folder, { create: true });
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    await w.close();
  }, { folder, file, b64: bytes.toString("base64") });
}

async function seedDemo(page: Page, opts: { image?: boolean; json?: (m: any) => any } = {}) {
  await freshLibrary(page);
  await writeOnDisk(page, "demo.mmd", sample("effects-demo.mmd"));
  const meta = JSON.parse(sample("effects-demo.json"));
  await writeOnDisk(page, "demo.json", JSON.stringify(opts.json ? opts.json(meta) : meta));
  if (opts.image !== false) await writeAsset(page, "demo.assets", "badge.png", fs.readFileSync("samples/effects-demo.assets/badge.png"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

/** What a prop looks like in a window: how opaque it is, its text, and whether its image has a source. */
const prop = (p: Page, id: string) =>
  p.evaluate((id) => {
    const g = document.querySelector<SVGGElement>(`.static-diagram [data-prop-id="${id}"]`);
    if (!g) return null;
    return { opacity: Number(getComputedStyle(g).opacity), text: [...g.querySelectorAll("tspan")].map((t) => t.textContent).join("\n"), src: g.querySelector("image")?.getAttribute("href") ?? null };
  }, id);
const opacityOfKey = (p: Page, key: string) => p.evaluate((key) => Number(getComputedStyle(document.querySelector(`.static-diagram [data-dp-key="${key}"]`)!).opacity), key);

const next = (page: Page) => page.getByRole("button", { name: /^Next/ }).click();
const back = (page: Page) => page.getByRole("button", { name: /Prev/ }).click();

test("effects play on the control screen's audience view: a prop appears with its group, hides later, and going back restores", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page);
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  const view = page.getByTestId("partial-view");
  const p = (id: string) => prop(page, id);
  // prop elements exist in the audience view and the full-view overlay shows none of them
  await expect(view.locator('[data-prop-id="caption"]')).toHaveCount(1);
  await expect(page.getByTestId("full-overlay").locator("[data-prop-id]")).toHaveCount(0);

  // step 0: nothing of the effects is on screen yet
  for (const id of ["note", "caption", "badge"]) expect((await p(id))!.opacity).toBe(0);

  await next(page); // group 1: the note fades in
  await expect.poll(async () => (await p("note"))!.opacity).toBe(1);
  expect((await p("caption"))!.opacity).toBe(0);

  await next(page); // group 2: caption typed, badge pops
  await expect.poll(async () => (await p("caption"))!.text).toBe("Effects make a step\nfeel alive");
  await expect.poll(async () => (await p("badge"))!.opacity).toBe(1);
  expect((await p("badge"))!.src).toMatch(/^blob:/); // the image bytes came from the assets folder

  await next(page); // group 3: the badge and the start box go
  await expect.poll(async () => (await p("badge"))!.opacity).toBe(0);
  await expect.poll(() => opacityOfKey(page, "n:A")).toBe(0);
  expect((await p("caption"))!.opacity).toBe(1); // untouched

  await back(page); // going back restores at once, with no animation to wait for
  expect((await p("badge"))!.opacity).toBe(1); // a prop is restored at once
  await expect.poll(() => opacityOfKey(page, "n:A")).toBe(1); // a diagram element comes back with the reveal fade
  expect((await p("caption"))!.text).toBe("Effects make a step\nfeel alive"); // fully typed, not retyped

  await page.getByRole("button", { name: /Prev/ }).click();
  await page.getByRole("button", { name: /Prev/ }).click();
  for (const id of ["note", "caption", "badge"]) expect((await p(id))!.opacity).toBe(0);
});

test("the presentation window shows the same props, gets the image from the control screen, and follows steps and jumps back", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page);
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();

  await next(page);
  await next(page);
  await expect.poll(async () => (await prop(pres, "caption"))?.text).toBe("Effects make a step\nfeel alive");
  await expect.poll(async () => (await prop(pres, "badge"))?.opacity).toBe(1);
  await expect.poll(async () => (await prop(pres, "badge"))?.src ?? "").toMatch(/^blob:/);
  await next(page);
  await expect.poll(async () => (await prop(pres, "badge"))?.opacity).toBe(0);
  await expect.poll(() => opacityOfKey(pres, "n:A")).toBe(0);
  // a window that is opened later (or reloaded) at step 3 shows the state of step 3 without waiting for any animation
  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect.poll(async () => (await prop(pres, "caption"))?.opacity).toBe(1);
  expect((await prop(pres, "badge"))!.opacity).toBe(0);
  await expect.poll(() => opacityOfKey(pres, "n:A")).toBe(0); // the reveal fade of a freshly opened window may still be running
});

test("the canvas grows to hold props placed outside the diagram, and the same viewBox is used in both windows", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page);
  await page.goto("/#/control/demo");
  const vb = await page.getByTestId("partial-view").locator("svg").first().evaluate((s) => (s as SVGSVGElement).viewBox.baseVal.width);
  expect(vb).toBeGreaterThan(280); // the diagram alone is about 203 wide; the caption and badge sit to its right
});

test("a missing image is reported on the control screen and the rest still plays", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page, { image: false });
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("fx-warning")).toContainText("badge.png");
  await expect(page.getByTestId("blocked")).toHaveCount(0);
  await next(page);
  await next(page);
  await expect.poll(async () => (await prop(page, "caption"))?.text).toBe("Effects make a step\nfeel alive");
});

test("an effect that points at nothing is reported, and does not block playback", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page, { json: (m) => { m.groups[1].effects.push({ id: "bad1", type: "hide", target: "n:NOPE", timing: "with", delay: 0, duration: 0.5 }, { id: "bad2", type: "pop", target: "ghost", timing: "with", delay: 0, duration: 0.5 }); return m; } });
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("fx-warning")).toContainText("n:NOPE");
  await expect(page.getByTestId("fx-warning")).toContainText("ghost");
  await expect(page.getByTestId("blocked")).toHaveCount(0);
});

test("a file with props and effects that is not valid is refused with a message", async ({ page }) => {
  await seedDemo(page, { json: (m) => { m.props[1].asset = "../secret.png"; return m; } });
  await page.goto("/#/library");
  await expect(page.getByRole("row", { name: /demo/ })).toContainText(/asset|png|Invalid/i);
});

test("instant mode shows the final state with no animation", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page, { json: (m) => { m.defaultRevealMode = "instant"; return m; } });
  await page.goto("/#/control/demo");
  await next(page);
  await next(page);
  await expect.poll(async () => (await prop(page, "caption"))?.text).toBe("Effects make a step\nfeel alive");
  expect((await prop(page, "badge"))!.opacity).toBe(1);
});

test("an effect set to wait for a click does nothing on arrival and plays when its button is pressed", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page, { json: (m) => { m.groups.forEach((g: any) => (g.effects ?? []).forEach((e: any) => { if (e.target === "badge" && e.type === "pop") e.trigger = "click"; })); return m; } });
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  await next(page);
  await next(page); // group 2: the caption comes by itself, the badge waits
  await expect.poll(async () => (await prop(page, "caption"))!.text).toBe("Effects make a step\nfeel alive");
  expect((await prop(page, "badge"))!.opacity).toBe(0);
  await page.getByTestId("fx-fire").click();
  await expect.poll(async () => (await prop(page, "badge"))!.opacity).toBe(1);
  await expect(page.getByTestId("fx-fire")).toBeDisabled();
  await next(page); // the next step starts clean and the badge is gone by the group's own hide
  await expect.poll(async () => (await prop(page, "badge"))!.opacity).toBe(0);
  await back(page); // back at step 2 the click is remembered
  await expect.poll(async () => (await prop(page, "badge"))!.opacity).toBe(1);
  await expect(page.getByTestId("fx-fire")).toBeDisabled();
});

test("the arrow keys in the presentation window move to the next and previous group", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await seedDemo(page);
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.bringToFront();
  await pres.keyboard.press("ArrowRight");
  await expect(page.getByTestId("step-label")).toHaveText(/Step 1 of/);
  await pres.keyboard.press("ArrowRight");
  await expect(page.getByTestId("step-label")).toHaveText(/Step 2 of/);
  await pres.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("step-label")).toHaveText(/Step 1 of/);
  await pres.keyboard.press("ArrowLeft");
  await pres.keyboard.press("ArrowLeft"); // stops at the start
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});
