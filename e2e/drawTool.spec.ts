import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function open(page: Page) {
  await page.setViewportSize({ width: 1700, height: 1100 });
  await freshLibrary(page);
  await writeOnDisk(page, "demo.mmd", sample("effects-demo.mmd"));
  const meta = JSON.parse(sample("effects-demo.json"));
  delete meta.props;
  meta.groups.forEach((g: any) => { delete g.effects; delete g.props; delete g.children; });
  await writeOnDisk(page, "demo.json", JSON.stringify(meta));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/demo");
  await expect(page.locator(".diagram svg")).toBeVisible();
  await page.getByTestId("group-0").click(); // the group being edited: a new prop belongs to it
  await page.getByRole("tab", { name: /^Props/ }).click();
}
const disk = async (page: Page) => JSON.parse((await diskFiles(page))["demo.json"]);
/** Draws one stroke from point to point, in offsets from the diagram's top-left corner. */
async function stroke(page: Page, pts: [number, number][]) {
  const b = (await page.locator(".diagram svg").first().boundingBox())!;
  await page.mouse.move(b.x + pts[0][0], b.y + pts[0][1]);
  await page.mouse.down();
  for (const [x, y] of pts.slice(1)) await page.mouse.move(b.x + x, b.y + y, { steps: 4 });
  await page.mouse.up();
}
const sketchStrokes = (page: Page) => page.locator("[data-dp-sketch] [data-sketch-stroke]");

test("Draw: strokes appear as you draw, Undo and Clear work, Done makes one prop in the group being edited", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await expect(page.getByTestId("sketch-bar")).toBeVisible();
  await expect(page.getByTestId("sketch-count")).toContainText("Press and drag");
  await stroke(page, [[60, 80], [120, 60], [180, 100], [220, 70]]);
  await stroke(page, [[60, 160], [220, 160]]);
  await expect(sketchStrokes(page)).toHaveCount(2);
  await expect(page.getByTestId("sketch-count")).toContainText("2 strokes");
  await page.getByTestId("sketch-undo").click();
  await expect(sketchStrokes(page)).toHaveCount(1);
  await stroke(page, [[80, 200], [200, 210]]);
  await expect(sketchStrokes(page)).toHaveCount(2);
  await page.getByTestId("sketch-clear").click();
  await expect(sketchStrokes(page)).toHaveCount(0);
  await stroke(page, [[60, 80], [120, 60], [180, 100], [220, 70]]);
  await stroke(page, [[60, 160], [220, 160]]);
  await page.getByTestId("sketch-done").click();
  await expect(page.getByTestId("sketch-bar")).toHaveCount(0);
  // one drawing prop, selected, on the canvas, listed, and owned by the group being edited
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
  await expect(page.getByTestId("props-panel").getByRole("button", { name: /^Drawing:/ })).toHaveCount(1);
  await save(page);
  const m = await disk(page);
  expect(m.props).toHaveLength(1);
  expect(m.props[0].kind).toBe("drawing");
  expect(m.props[0].strokes).toHaveLength(2);
  expect(m.groups[0].props).toEqual([m.props[0].id]);
});

test("Done or Escape with nothing drawn makes nothing, Discard throws the sketch away, Enter keeps it, and a drawing can get more strokes", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("sketch-bar")).toHaveCount(0);
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(0);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.getByTestId("sketch-discard").click();
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(0);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.keyboard.press("Enter");
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
  // more strokes onto the selected drawing: still one prop, now three strokes, and the box grew
  const before = await page.locator(".diagram [data-dp-props] [data-prop-id] path").count();
  await page.getByTestId("add-strokes").click();
  await expect(page.getByTestId("sketch-bar")).toContainText("Adding strokes");
  await stroke(page, [[60, 200], [220, 220]]);
  await stroke(page, [[100, 240], [180, 250]]);
  await page.keyboard.press("Control+z");
  await expect(sketchStrokes(page)).toHaveCount(1);
  await page.getByTestId("sketch-done").click();
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
  expect(await page.locator(".diagram [data-dp-props] [data-prop-id] path").count()).toBe(before + 1);
  await save(page);
  const m = await disk(page);
  expect(m.props).toHaveLength(1);
  expect(m.props[0].strokes).toHaveLength(2);
});

test("colour and width are used, the drawing moves and resizes like a prop, and the pen is its Reveal style and can be previewed", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await page.getByRole("button", { name: "Pen colour #2563eb" }).click();
  await page.getByTestId("sketch-width").fill("9");
  await stroke(page, [[60, 80], [120, 60], [180, 100], [220, 70]]);
  await page.getByTestId("sketch-done").click();
  await save(page);
  let m = await disk(page);
  expect(m.props[0].strokes[0].color).toBe("#2563eb");
  expect(m.props[0].strokes[0].width).toBe(9);
  const id = m.props[0].id;
  // move it by the keyboard (focus is on the canvas after the drawing was made selected)
  const x0 = m.props[0].x;
  await page.locator(".diagram").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await save(page);
  m = await disk(page);
  expect(m.props[0].x).toBe(x0 + 10);
  // the pen was set as the drawing's Reveal style (Props tab); it can be switched off, and previewed
  await expect(page.getByTestId("reveal-style")).toHaveValue("pen");
  await page.getByLabel("Reveal shows a pen").uncheck();
  await save(page);
  m = await disk(page);
  expect(m.props[0].reveal).toMatchObject({ style: "pen", showPen: false });
  expect(m.groups[0].effects ?? []).toEqual([]); // a reveal is not an effect entry
  await page.getByTestId("reveal-preview").click();
  await expect(page.locator(".diagram [data-prop-id]")).toHaveCount(1);
  // the sketch tools pass an accessibility check while drawing
  await page.getByTestId("add-drawing").click();
  const axe = await new AxeBuilder({ page }).include('[data-testid="sketch-bar"]').analyze();
  expect(axe.violations).toEqual([]);
});

test("a drawing with no group can be dragged onto a group or a prop group, back to the tray, or moved with a select", async ({ page }) => {
  await open(page);
  // group 1 is being edited, so the new drawing joins it
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.getByTestId("sketch-done").click();
  await save(page);
  let m = await disk(page);
  const id = m.props[0].id;
  expect(m.groups[0].props).toEqual([id]); // it joined the group being edited ...
  // ... so take it out with the select in the Props tab, then see it in the tray on the Groups tab
  await page.getByTestId("prop-home").selectOption("");
  await page.getByRole("tab", { name: /^Groups/ }).click();
  await expect(page.getByTestId(`free-prop-${id}`)).toBeVisible();
  // drag it onto group 2: it is now owned by group 2 and leaves the tray
  const row = page.getByTestId(`free-prop-${id}`);
  const target = page.getByTestId("group-1");
  const a = (await row.boundingBox())!, b = (await target.boundingBox())!;
  await page.mouse.move(a.x + 20, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId(`free-prop-${id}`)).toHaveCount(0);
  await save(page);
  m = await disk(page);
  expect(m.groups[1].props).toEqual([id]);
  expect(m.groups[0].props ?? []).toEqual([]);
  // and back: drop it on the tray
  const leaf = page.getByTestId(`leaf-prop-${id}`);
  await expect(leaf).toBeVisible();
  const tray = page.getByTestId("unassigned-props");
  const l = (await leaf.boundingBox())!, t = (await tray.boundingBox())!;
  await page.mouse.move(l.x + 30, l.y + l.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + 40, t.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId(`free-prop-${id}`)).toBeVisible();
  await save(page);
  m = await disk(page);
  expect([...m.groups.flatMap((g: any) => g.props ?? [])]).toEqual([]);
  // the select in the Props tab moves it into a group too
  await page.getByRole("tab", { name: /^Props/ }).click();
  if (!(await page.getByTestId("prop-home").isVisible())) await page.getByTestId(`prop-item-${id}`).click(); // it may still be selected
  await page.getByTestId("prop-home").selectOption({ index: 3 }); // no group, then groups 1, 2, 3
  await save(page);
  m = await disk(page);
  expect(m.groups[2].props).toEqual([id]);
});

test("moving a drawing to another group keeps its reveal style: it belongs to the prop", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [120, 60], [180, 100], [220, 70]]);
  await page.getByTestId("sketch-done").click();
  await save(page);
  let m = await disk(page);
  const id = m.props[0].id;
  expect(m.props[0].reveal.style).toBe("pen");
  expect(m.groups[0].effects ?? []).toEqual([]);
  // move it to group 2 with the select in the Props tab
  await page.getByTestId("prop-home").selectOption({ index: 2 });
  await save(page);
  m = await disk(page);
  expect(m.groups[1].props).toEqual([id]);
  expect(m.props[0].reveal.style).toBe("pen");
  await expect(page.getByTestId("reveal-style")).toHaveValue("pen");
  // and by drag on the Groups tab, onto group 3
  await page.getByRole("tab", { name: /^Groups/ }).click();
  const leaf = page.getByTestId(`leaf-prop-${id}`);
  await expect(leaf).toBeVisible();
  const a = (await leaf.boundingBox())!, b = (await page.getByTestId("group-2").boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await save(page);
  m = await disk(page);
  expect(m.groups[2].props).toEqual([id]);
  expect(m.props[0].reveal.style).toBe("pen");
  // the tree shows it as a chip on the prop
  await expect(page.getByTestId(`leaf-prop-${id}`).locator(".chip")).toContainText("Pen drawing");
});

test("a new drawing gets the pen as its Reveal style by itself, and Add strokes keeps it", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.keyboard.press("Enter");
  await save(page);
  const m = await disk(page);
  expect(m.props[0].reveal).toMatchObject({ style: "pen" });
  expect(m.props[0].reveal.speed).toBeGreaterThan(0); // the pen has a speed, so a longer line takes longer
  expect(m.groups[0].effects ?? []).toEqual([]);
  await expect(page.getByTestId("reveal-style")).toHaveValue("pen");
  await page.getByTestId("add-strokes").click();
  await stroke(page, [[60, 200], [220, 220]]);
  await page.keyboard.press("Enter");
  await save(page);
  const after = await disk(page);
  expect(after.props[0].strokes).toHaveLength(2);
  expect(after.props[0].reveal.style).toBe("pen");
});

test("a prop is dragged from the Props list onto a group in the same tab, and keeps its reveal style", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.keyboard.press("Enter");
  await save(page);
  const id = (await disk(page)).props[0].id;
  await expect(page.getByTestId("prop-homes")).toBeVisible();
  const row = page.getByTestId(`prop-item-${id}`);
  const home = page.getByTestId((await disk(page)).groups[1].id.replace(/^/, "home-"));
  const a = (await row.boundingBox())!, b = (await home.boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await save(page);
  let m = await disk(page);
  expect(m.groups[1].props).toEqual([id]);
  expect(m.props[0].reveal.style).toBe("pen");
  // and out again, onto "No group"
  const none = page.getByTestId("home-none");
  const row2 = page.getByTestId(`prop-item-${id}`);
  const c = (await row2.boundingBox())!, n = (await none.boundingBox())!;
  await page.mouse.move(c.x + 30, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(n.x + 40, n.y + n.height / 2, { steps: 8 });
  await page.mouse.up();
  await save(page);
  m = await disk(page);
  expect(m.groups.flatMap((g: any) => g.props ?? [])).toEqual([]);
});

test("a drawing is dragged from the canvas onto a group card in the Groups tab and joins it", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[60, 80], [200, 100]]);
  await page.keyboard.press("Enter");
  await save(page);
  const id = (await disk(page)).props[0].id;
  await page.getByRole("tab", { name: /^Groups/ }).click();
  const hit = page.locator(`[data-prop-hit="${id}"]`);
  await expect(hit).toBeVisible();
  const h = (await hit.boundingBox())!, card = (await page.getByTestId("group-2").boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(card.x + 40, card.y + card.height / 2, { steps: 12 });
  await page.mouse.up();
  await save(page);
  const m = await disk(page);
  expect(m.groups[2].props).toEqual([id]);
  expect(m.props[0].reveal.style).toBe("pen");
  expect(m.props[0].x).toBeLessThan(200); // it was not also moved on the canvas
  await expect(page.getByTestId(`leaf-prop-${id}`)).toBeVisible();
});

test("the pen's speed slider sets the speed and shows the time, in the Props tab and in the group editor, and Add strokes makes it take longer", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-drawing").click();
  await stroke(page, [[40, 80], [200, 100], [60, 160]]);
  await page.keyboard.press("Enter");
  await save(page);
  const id = (await disk(page)).props[0].id;
  const time = async () => Number((await page.getByTestId("reveal-time").textContent())!.replace(/[^0-9.]/g, ""));
  const slow = await (async () => { await page.getByTestId("reveal-speed").fill("1"); return time(); })();
  const fast = await (async () => { await page.getByTestId("reveal-speed").fill("10"); return time(); })();
  expect(fast).toBeLessThan(slow);
  await save(page);
  let m = await disk(page);
  expect(m.props[0].reveal.speed).toBeGreaterThan(500); // level 10
  expect(m.props[0].reveal.duration).toBeUndefined(); // the time follows the speed
  // the same control is in the group editor, for each prop of the group, and edits the same value
  const groupSpeed = page.getByTestId(`group-reveal-speed-${id}`);
  await expect(groupSpeed).toBeVisible();
  await groupSpeed.fill("3");
  await save(page);
  m = await disk(page);
  expect(m.props[0].reveal.speed).toBeLessThan(100);
  await expect(page.getByTestId("reveal-speed")).toHaveValue("3");
  // more strokes at the same speed take longer
  const before = await time();
  await page.getByTestId("add-strokes").click();
  await stroke(page, [[60, 200], [220, 240], [80, 260]]);
  await page.keyboard.press("Enter");
  await expect.poll(time).toBeGreaterThan(before);
  // the style can be changed from the group editor, and the pen controls give way to a plain duration
  await page.getByTestId(`group-reveal-style-${id}`).selectOption("pop");
  await expect(page.getByTestId(`group-reveal-speed-${id}`)).toHaveCount(0);
  await expect(page.getByLabel(/duration in seconds/).first()).toBeVisible();
  await save(page);
  expect((await disk(page)).props[0].reveal.style).toBe("pop");
});
