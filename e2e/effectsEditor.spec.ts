import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");
const PNG = fs.readFileSync("samples/effects-demo.assets/badge.png");

async function openDemo(page: Page, edit?: (m: any) => any) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "demo.mmd", sample("effects-demo.mmd"));
  const meta = JSON.parse(sample("effects-demo.json"));
  await writeOnDisk(page, "demo.json", JSON.stringify(edit ? edit(meta) : meta));
  await page.evaluate(async (b64) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await root.getDirectoryHandle("demo.assets", { create: true });
    const w = await (await dir.getFileHandle("badge.png", { create: true })).createWritable();
    await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    await w.close();
  }, PNG.toString("base64"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/demo");
  await expect(page.locator(".diagram svg")).toBeVisible();
}
const noProps = (m: any) => { delete m.props; m.groups.forEach((g: any) => delete g.effects); return m; };

const disk = async (page: Page) => JSON.parse((await diskFiles(page))["demo.json"]);
const propG = (page: Page, id: string) => page.locator(`.diagram [data-prop-id="${id}"]`);
const tab = (page: Page, name: RegExp | string) => page.getByRole("tab", { name });

test("the canvas shows the props and the editor lists them; a selected one shows its fields", async ({ page }) => {
  await openDemo(page);
  await expect(page.locator(".diagram [data-prop-id]")).toHaveCount(3);
  await tab(page, /Props \(3\)/).click();
  await expect(page.getByTestId("props-panel")).toBeVisible();
  await page.getByTestId("prop-item-caption").click();
  await expect(page.getByTestId("prop-text")).toHaveValue("Effects make a step\nfeel alive");
  await page.getByTestId("prop-item-badge").click();
  await expect(page.getByLabel("Prop description")).toHaveValue("A blue badge");
});

test("Add text puts a text on the canvas; its fields edit it; Delete removes it; saving writes it", async ({ page }) => {
  await openDemo(page, noProps);
  await tab(page, /^Props/).click();
  await page.getByTestId("add-text").click();
  const g = page.locator(".diagram [data-prop-id]");
  await expect(g).toHaveCount(1);
  await expect(page.getByTestId("prop-text")).toHaveValue("New text");
  await page.getByTestId("prop-text").fill("Hello world");
  await expect(g.locator("tspan")).toHaveText("Hello world");
  await page.getByLabel("Prop size").fill("40");
  await expect(g.locator("text")).toHaveAttribute("font-size", "40");
  await page.getByLabel("Prop x").fill("55");
  await expect(g.locator("text")).toHaveAttribute("x", "55");
  await save(page);
  const m = await disk(page);
  expect(m.props).toHaveLength(1);
  expect(m.props[0]).toMatchObject({ kind: "text", text: "Hello world", fontSize: 40, x: 55 });
  await page.getByTestId("delete-prop").click();
  await expect(g).toHaveCount(0);
  await save(page);
  expect((await disk(page)).props).toBeUndefined(); // no empty list is written
});

test("a prop is moved by dragging it, snaps to the diagram's edge, and can be nudged and deleted from the keyboard", async ({ page }) => {
  await openDemo(page);
  const before = (await disk(page)).props.find((p: any) => p.id === "caption");
  const hit = page.locator('[data-prop-hit="caption"]');
  const box = (await hit.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 30, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await tab(page, /Props/).click();
  await expect(page.getByLabel("Prop x")).not.toHaveValue(String(before.x));
  const moved = { x: Number(await page.getByLabel("Prop x").inputValue()), y: Number(await page.getByLabel("Prop y").inputValue()) };
  expect(moved.y).toBeGreaterThan(before.y); // moved down
  expect(moved.x).toBeLessThan(before.x); // and left

  // arrow keys nudge the selected prop (Shift for ten), after the canvas has the focus
  await page.locator('[data-prop-hit="caption"]').click(); // the middle: the corners carry the resize handles
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.getByLabel("Prop x")).toHaveValue(String(moved.x + 1));
  await expect(page.getByLabel("Prop y")).toHaveValue(String(moved.y + 10));

  await page.keyboard.press("Delete");
  await expect(propG(page, "caption")).toHaveCount(0);
  // the effects that used it went with it
  await save(page);
  const m = await disk(page);
  expect(m.props.map((p: any) => p.id)).not.toContain("caption");
  expect(JSON.stringify(m.groups)).not.toContain('"target":"caption"');
});

test("dragging a corner of the selected image resizes it in proportion", async ({ page }) => {
  await openDemo(page);
  await page.locator('[data-prop-hit="badge"]').click({ position: { x: 5, y: 5 } });
  const handle = page.locator('[data-prop-handle="badge:se"]');
  await expect(handle).toBeVisible();
  const b = (await handle.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 40, { steps: 5 });
  await page.mouse.up();
  await tab(page, /Props/).click();
  const w = Number(await page.getByLabel("Prop w").inputValue()), h = Number(await page.getByLabel("Prop h").inputValue());
  expect(w).toBeGreaterThan(60);
  expect(Math.abs(w - h)).toBeLessThan(0.5); // the badge is square and stays square
  expect(Number(await page.getByLabel("Prop x").inputValue())).toBe(240); // the opposite corner stayed where it was
});

test("Add image copies the file into the assets folder and puts an image prop on the canvas; a bad file is refused by name", async ({ page }) => {
  await openDemo(page, noProps);
  await tab(page, /^Props/).click();
  await page.getByTestId("image-file").setInputFiles([
    { name: "My Logo.png", mimeType: "image/png", buffer: PNG },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
  ]);
  await expect(page.locator(".diagram [data-prop-id] image")).toHaveCount(1);
  await expect(page.getByTestId("prop-message")).toContainText("notes.txt");
  await save(page);
  const m = await disk(page);
  expect(m.props).toHaveLength(1);
  expect(m.props[0]).toMatchObject({ kind: "image", asset: "My Logo.png" });
  const assets = await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await root.getDirectoryHandle("demo.assets");
    const out: string[] = [];
    // @ts-expect-error values() is not in the DOM typings used here
    for await (const e of dir.values()) out.push(e.name);
    return out.sort();
  });
  expect(assets).toContain("My Logo.png");
});

test("an image file dropped on the diagram is added where it was dropped", async ({ page }) => {
  await openDemo(page, noProps);
  const diagram = page.locator(".diagram");
  await diagram.evaluate(async (el, b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "dropped.png", { type: "image/png" }));
    const r = el.querySelector("svg")!.getBoundingClientRect();
    for (const type of ["dragover", "drop"]) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5, bubbles: true, cancelable: true }));
  }, PNG.toString("base64"));
  await expect(page.locator(".diagram [data-prop-id] image")).toHaveCount(1);
  await save(page);
  const p = (await disk(page)).props[0];
  expect(p).toMatchObject({ kind: "image", asset: "dropped.png" });
  // centred (within a few units) on where it was dropped: the middle of the canvas
  const vb = await page.locator(".diagram svg").evaluate((s) => (s as SVGSVGElement).viewBox.baseVal.width);
  expect(Math.abs(p.x + p.w / 2 - vb / 2)).toBeLessThan(vb * 0.12);
});

test("the Effects panel adds, edits, reorders and removes effects, and the file keeps them", async ({ page }) => {
  await openDemo(page, (m) => { m.groups.forEach((g: any) => delete g.effects); return m; });
  await page.getByTestId("group-1").click();
  const panel = page.getByTestId("effects-editor");
  await expect(panel).toContainText("None.");
  // the list adds fading in and out (how a prop appears is its Reveal style, in the Props tab); with nothing selected the first prop is used
  await expect(panel.getByTestId("add-effect-pop")).toHaveCount(0);
  await panel.getByTestId("add-effect-show").click();
  await panel.getByTestId("add-effect-hide").click();
  await expect(panel.locator("li")).toHaveCount(2);
  await expect(panel.getByLabel("Effect 1 type")).toHaveValue("show");
  await expect(panel.getByLabel("Effect 2 type")).toHaveValue("hide");
  await panel.getByLabel("Effect 1 timing").selectOption("after");
  await panel.getByLabel("Effect 1 delay in seconds").fill("0.5");
  await panel.getByLabel("Effect 1 duration in seconds").fill("2");
  await panel.getByLabel("Move effect 2 up").click();
  await expect(panel.getByLabel("Effect 1 type")).toHaveValue("hide");
  await save(page);
  const fx = (await disk(page)).groups[1].effects;
  expect(fx.map((e: any) => e.type)).toEqual(["hide", "show"]);
  expect(fx[1]).toMatchObject({ timing: "after", delay: 0.5, duration: 2 });
  await panel.getByLabel("Remove effect 1").click();
  await panel.getByLabel("Remove effect 1").click();
  await expect(panel).toContainText("None.");
  await save(page);
  expect((await disk(page)).groups[1].effects).toBeUndefined();
});

test("an effect aimed at a selected diagram element, and an effect that points at nothing is flagged in the panel", async ({ page }) => {
  await openDemo(page, (m) => { m.groups.forEach((g: any) => delete g.effects); m.groups[1].effects = [{ id: "bad", type: "pop", target: "ghost", timing: "with", delay: 0, duration: 1 }]; return m; });
  await page.getByTestId("group-1").click();
  const panel = page.getByTestId("effects-editor");
  await expect(panel).toContainText('The prop "ghost" does not exist.');
  await page.locator('.diagram [data-dp-key="n:A"]').first().click({ modifiers: ["Shift"] });
  await panel.getByLabel("Effect 1 use selected element").click();
  await expect(panel.getByLabel("Effect 1 target")).toContainText("Diagram");
  await expect(panel).toContainText("pop works on a prop, not on a diagram element."); // and it says why that does not make sense
  await panel.getByLabel("Effect 1 type").selectOption("hide");
  await expect(panel).not.toContainText("does not exist");
  await expect(panel).not.toContainText("works on a prop");
});

test("Play effects shows the group's step, and a prop that is not on screen yet is drawn faint", async ({ page }) => {
  await openDemo(page);
  const op = (id: string) => propG(page, id).evaluate((g) => Number(getComputedStyle(g).opacity));
  await page.getByTestId("group-1").click(); // group 2, "The work": at step 2 the caption and badge are on screen
  await expect.poll(() => op("caption")).toBe(1);
  await page.getByTestId("group-0").click(); // step 1: caption and badge do not exist yet, so they are faint, not gone
  await expect.poll(() => op("caption")).toBeCloseTo(0.3, 1);
  await expect.poll(() => op("note")).toBe(1);
  await page.getByTestId("group-1").click();
  await page.getByTestId("play-effects").click();
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expect.poll(async () => (await propG(page, "caption").locator("tspan").allTextContents()).join("\n"), { timeout: 8000 }).toBe("Effects make a step\nfeel alive");
});

test("saving keeps the props and effects of the file unchanged when nothing was edited", async ({ page }) => {
  await openDemo(page);
  const original = JSON.parse(sample("effects-demo.json"));
  await page.getByTestId("group-0").click();
  await page.getByRole("textbox", { name: /Name of group 1/ }).fill("The start, renamed");
  await save(page);
  const m = await disk(page);
  expect(m.props).toEqual(original.props);
  expect(m.groups[1].effects).toEqual(original.groups[1].effects);
  expect(m.groups[0].name).toBe("The start, renamed");
});

test("the control screen lists the step's effects and Replay and Skip reach the presentation window", async ({ page }) => {
  await openDemo(page);
  await page.goto("/#/control/demo");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("fx-strip")).toHaveCount(0); // step 0 has no effects
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("fx-strip")).toContainText("type out");
  await expect(page.getByTestId("fx-strip")).toContainText("Effects make a step");
  const text = (p: Page) => p.evaluate(() => [...(document.querySelector('.static-diagram [data-prop-id="caption"]')?.querySelectorAll("tspan") ?? [])].map((t) => t.textContent).join("\n"));
  await expect.poll(() => text(pres)).toBe("Effects make a step\nfeel alive");
  // Replay retypes it in both windows (catch it part-way), and Skip finishes at once
  await page.getByTestId("fx-replay").click();
  await expect.poll(async () => (await text(pres)).length, { timeout: 4000 }).toBeLessThan("Effects make a step\nfeel alive".length);
  await page.getByTestId("fx-skip").click();
  await expect.poll(() => text(pres)).toBe("Effects make a step\nfeel alive");
  await expect.poll(() => text(page)).toBe("Effects make a step\nfeel alive");
});
