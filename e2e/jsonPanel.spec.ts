import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { SAMPLE, SAMPLE_GROUPS, diskFiles, freshLibrary, makeGroup, newPresentation, save, seedPresentation, selectGroup, sourceBox, writeNarration, writeOnDisk } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
});

const showJson = (page: Page) => page.getByRole("button", { name: "Show JSON" });
const hideJson = (page: Page) => page.getByRole("button", { name: "Hide JSON" });
const showSource = (page: Page) => page.getByRole("button", { name: "Show Mermaid source" });
const hideSource = (page: Page) => page.getByRole("button", { name: "Hide Mermaid source" });
const text = (page: Page) => page.getByTestId("json-text");
const note = (page: Page) => page.getByTestId("json-note");

async function openEditor(page: Page, opts: { notes?: boolean } = { notes: true }) {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: opts.notes });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
}

test("the rail has a JSON button below Mermaid source, in the same style, and both panels start collapsed", async ({ page }) => {
  await openEditor(page);
  await expect(showSource(page)).toBeVisible();
  await expect(showJson(page)).toBeVisible();
  await expect(showJson(page)).toHaveAttribute("aria-expanded", "false");
  await expect(showJson(page)).toHaveAttribute("aria-controls", "json-view");
  const a = (await showSource(page).boundingBox())!;
  const b = (await showJson(page).boundingBox())!;
  expect(b.y).toBeGreaterThan(a.y + a.height); // below it
  expect(Math.abs(b.x - a.x)).toBeLessThan(2); // aligned
  expect(Math.round(b.width)).toBe(Math.round(a.width)); // the same width
  const style = (loc: ReturnType<Page["locator"]>) => loc.evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopColor, c.borderRadius, c.fontSize]; });
  expect(await style(showJson(page))).toEqual(await style(showSource(page)));
  await expect(page.getByTestId("json-text")).toHaveCount(0);
  await expect(page.getByLabel("Mermaid source", { exact: true })).toBeHidden();
});

test("clicking JSON opens a read-only view of the presentation file, pretty printed", async ({ page }) => {
  // a sample file, as the app writes it (including group colours), so that what is shown can be compared with the file itself
  await writeOnDisk(page, "sample.mmd", fs.readFileSync("samples/request-flow.mmd", "utf8"));
  await writeOnDisk(page, "sample.json", fs.readFileSync("samples/request-flow.json", "utf8"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/sample");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await showJson(page).click();
  await expect(text(page)).toBeVisible();
  await expect(hideJson(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".json-file")).toHaveText("sample.json");
  await expect(note(page)).toHaveText("As saved");

  // the same content as the file on disk. (Key order within a group is the app's own, so a hand-written file can differ in
  // order only; after a Save the text matches byte for byte, which another test checks.)
  const onDisk = (await diskFiles(page))["sample.json"];
  const shown = (await text(page).evaluate((e) => e.textContent))!;
  expect(JSON.parse(shown)).toEqual(JSON.parse(onDisk));
  expect(shown).toBe(JSON.stringify(JSON.parse(shown), null, 2)); // pretty printed with two-space indentation
  expect((await text(page).evaluate((e) => e.textContent))!.startsWith('{\n  "formatVersion": 1,\n')).toBe(true);

  // read only: it is text, not a field
  await expect(page.locator("pre.json")).not.toHaveAttribute("contenteditable", /.+/);
  await expect(page.locator("textarea:visible")).toHaveCount(0);
  await expect(text(page)).toHaveAttribute("tabindex", "0"); // reachable and scrollable from the keyboard
});

test("it is colour coded by type: keys, strings, numbers, and true/false each have their own colour", async ({ page }) => {
  await openEditor(page);
  const meta = JSON.parse(fs.readFileSync("samples/request-flow.json", "utf8"));
  delete meta.props; // a sample's own props may hold booleans too; this test wants the first boolean to be the one it sets
  meta.groups[0].showLabel = false; // a boolean to colour
  meta.groups[0].label = "Entry";
  meta.groups[0].labelOffset = { dx: 12.5, dy: -3 }; // numbers, one negative
  await writeOnDisk(page, "sample.json", JSON.stringify(meta, null, 2) + "\n");
  await page.reload();
  await showJson(page).click();
  await expect(text(page)).toBeVisible();

  const colour = (cls: string) => text(page).locator(`.${cls}`).first().evaluate((e) => getComputedStyle(e).color);
  const colours = { key: await colour("j-key"), string: await colour("j-string"), number: await colour("j-number"), boolean: await colour("j-boolean"), punct: await colour("j-punct") };
  expect(new Set(Object.values(colours)).size).toBe(5); // five different colours
  // what each class covers
  expect(await text(page).locator(".j-key").first().textContent()).toBe('"formatVersion"');
  expect(await text(page).locator(".j-number").first().textContent()).toBe("1");
  expect(await text(page).locator(".j-boolean").first().textContent()).toBe("false");
  expect(await text(page).locator(".j-string").first().textContent()).toBe('"flowchart"');
  const numbers = await text(page).locator(".j-number").allTextContents();
  expect(numbers).toEqual(expect.arrayContaining(["12.5", "-3"]));
  // keys and string values are never confused: every key is followed by a colon
  const keys = await text(page).locator(".j-key").allTextContents();
  expect(keys).toEqual(expect.arrayContaining(['"id"', '"name"', '"notes"', '"elements"', '"showLabel"', '"labelOffset"', '"dx"', '"dy"']));
  const strings = await text(page).locator(".j-string").allTextContents();
  expect(strings).toContain('"Entry"');
  expect(strings.some((s) => s === '"name"')).toBe(false);
});

test("it shows what Save would write right now, says so while there are unsaved changes, and matches the file after saving", async ({ page }) => {
  await openEditor(page);
  await showJson(page).click();
  await expect(note(page)).toHaveText("As saved");

  await writeNarration(page, 1, "A brand new narration, typed just now.");
  await expect(note(page)).toHaveText("Includes unsaved changes");
  await expect(note(page)).toHaveClass(/dirty/);
  await expect(text(page)).toContainText("A brand new narration, typed just now.");
  await page.getByLabel("Label of group 1").fill("Fresh label");
  await expect(text(page)).toContainText('"label": "Fresh label"');
  await page.getByLabel("Name of group 1").fill("Renamed");
  await expect(text(page)).toContainText('"name": "Renamed"');

  await save(page);
  await expect(note(page)).toHaveText("As saved");
  const onDisk = (await diskFiles(page))["sample.json"];
  expect(await text(page).evaluate((e) => e.textContent)).toBe(onDisk.trimEnd());
});

test("structure changes show up too: a new group, a deleted one, a reorder, and a hand-placed label", async ({ page }) => {
  await newPresentation(page, "live", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await page.getByRole("button", { name: "Show JSON" }).click().catch(() => undefined);
  if (await showJson(page).isVisible()) await showJson(page).click();
  await expect(text(page)).toBeVisible();
  const groupCount = async () => (JSON.parse((await text(page).evaluate((e) => e.textContent))!).groups as unknown[]).length;
  expect(await groupCount()).toBe(1);
  await makeGroup(page, ["n:C", "e:L_B_C_0"]);
  expect(await groupCount()).toBe(2);
  await page.getByRole("button", { name: "Delete group 2" }).click();
  expect(await groupCount()).toBe(1);
  await expect(text(page)).not.toContainText("showLabel");
  await selectGroup(page, 1); // the deleted group was the one being edited
  await page.getByLabel("Label of group 1").fill("Here");
  await page.getByRole("checkbox", { name: "Show in presentation" }).uncheck();
  await expect(text(page)).toContainText('"showLabel": false');
  await expect(text(page).locator(".j-boolean")).toHaveText("false");
});

test("long text wraps inside the panel instead of running off to the side", async ({ page }) => {
  await openEditor(page);
  await showJson(page).click();
  await writeNarration(page, 1, "word ".repeat(80) + "unbrokenwordunbrokenwordunbrokenwordunbrokenwordunbrokenwordunbrokenword");
  const overflow = await text(page).evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1); // no sideways scrolling
  const panel = (await page.locator(".json-panel").boundingBox())!;
  const col = (await page.locator(".col.src").boundingBox())!;
  expect(panel.x + panel.width).toBeLessThanOrEqual(col.x + col.width + 1); // inside its column
});

test("one panel at a time: switching, hiding, and the width the JSON panel takes", async ({ page }) => {
  await openEditor(page);
  const diagramWidth = async () => Math.round((await page.locator(".diagram").boundingBox())!.width);
  const collapsed = await diagramWidth();

  await showSource(page).click();
  await expect(page.getByLabel("Mermaid source", { exact: true })).toBeVisible();
  await expect(text(page)).toHaveCount(0);
  await expect(hideSource(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Show JSON" })).toBeVisible(); // a way across without collapsing first

  await page.getByRole("button", { name: "Show JSON" }).click(); // switch
  await expect(text(page)).toBeVisible();
  await expect(page.getByLabel("Mermaid source", { exact: true })).toBeHidden();
  await expect(hideJson(page)).toBeVisible();
  await expect(hideSource(page)).toHaveCount(0);
  await expect.poll(async () => Math.round((await page.locator(".col.src").boundingBox())!.width)).toBeGreaterThan(380); // wider than the source panel
  await expect.poll(diagramWidth).toBeLessThan(collapsed - 340);

  await page.getByRole("button", { name: "Show Mermaid source" }).click(); // and back
  await expect(page.getByLabel("Mermaid source", { exact: true })).toBeVisible();
  await expect(text(page)).toHaveCount(0);
  await expect.poll(async () => Math.round((await page.locator(".col.src").boundingBox())!.width)).toBeLessThan(340);

  await hideSource(page).click();
  await expect(showSource(page)).toBeVisible();
  await expect(showJson(page)).toBeVisible();
  await expect.poll(diagramWidth).toBe(collapsed);

  await showJson(page).click();
  await hideJson(page).click();
  await expect.poll(diagramWidth).toBe(collapsed);
});

test("the Mermaid source keeps what was typed when you look at the JSON and come back", async ({ page }) => {
  await openEditor(page);
  const box = await sourceBox(page);
  await box.fill(SAMPLE + "    I --> J[J: Extra]\n");
  await page.getByRole("button", { name: "Show JSON" }).click();
  await expect(text(page)).toBeVisible();
  await page.getByRole("button", { name: "Show Mermaid source" }).click();
  await expect(page.getByLabel("Mermaid source", { exact: true })).toHaveValue(SAMPLE + "    I --> J[J: Extra]\n");
});

test("it starts collapsed on every visit", async ({ page }) => {
  await openEditor(page);
  await showJson(page).click();
  await expect(text(page)).toBeVisible();
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await expect(text(page)).toHaveCount(0);
  await expect(showJson(page)).toBeVisible();
});

test("the buttons work from the keyboard, and the JSON text can be scrolled with the keyboard", async ({ page }) => {
  await openEditor(page);
  await showJson(page).focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toBeVisible();
  await expect.poll(async () => Math.round((await page.locator(".col.src").boundingBox())!.width)).toBeGreaterThan(380); // finished opening
  await text(page).focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => text(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await hideJson(page).focus();
  await page.keyboard.press("Space");
  await expect(text(page)).toHaveCount(0);
});

test("the JSON view works with an empty presentation too", async ({ page }) => {
  await newPresentation(page, "blank", "flowchart LR\n  A --> B");
  await page.getByRole("button", { name: "Show JSON" }).click().catch(() => undefined);
  if (await showJson(page).isVisible()) await showJson(page).click();
  await expect(text(page)).toBeVisible();
  const parsed = JSON.parse((await text(page).evaluate((e) => e.textContent))!);
  expect(parsed.groups).toEqual([]);
  expect(parsed.formatVersion).toBe(1);
});

test("axe finds nothing with the JSON view open, colours included", async ({ page }) => {
  await openEditor(page);
  await showJson(page).click();
  await expect(text(page)).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id}: ${x.help} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
  await selectGroup(page, 1);
  const v2 = (await new AxeBuilder({ page }).include(".json-panel").withRules(["color-contrast"]).analyze()).violations.map((x) => x.id);
  expect(v2).toEqual([]);
});
