import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

async function project(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-home")).toBeVisible();
}
const readFile = (page: Page, path: string) => page.evaluate(async (path) => {
  let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
  const parts = path.split("/");
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  return (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
}, path);

test("a template is made and edited, and a slide made from it can be reworded and trimmed", async ({ page }) => {
  await project(page);
  await page.getByTestId("templates-link").click();
  await page.getByRole("button", { name: "Create the first template" }).click();
  await page.getByLabel("Template name").fill("Timeline card");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("template-editor")).toBeVisible();
  await expect(page).toHaveURL(/#\/templates\/timeline-card$/);

  // a card, a caption on it, and a step that shows both
  await page.getByTestId("tpl-add-box").click();
  await page.getByTestId("tpl-add-text").click();
  await page.getByLabel("Element text", { exact: true }).fill("1950\nFirst computer");
  await page.getByLabel("Wrap width", { exact: true }).fill("300");
  await page.getByLabel("Template type").fill("flow");
  await page.getByLabel("When to use").fill("Showing dates in order\nA short history");
  await page.getByLabel("Template tags").fill("history, dates");
  await page.getByTestId("tpl-add-step").click();
  await page.getByLabel("Step name step1").fill("1950");
  await page.getByLabel("step1 includes box").check();
  await page.getByLabel("step1 includes text").check();
  await page.getByTestId("template-save").click();
  await expect.poll(() => readFile(page, "templates/timeline-card/template.yaml")).toContain('"text": "1950\\nFirst computer"');
  const yaml = await readFile(page, "templates/timeline-card/template.yaml");
  expect(yaml).toContain('"elements": ["box", "text"]');
  expect(yaml).toContain('"background"');
  expect(yaml).toContain('"type": "flow"');
  expect(yaml).toContain('"A short history"');

  const violations = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => `${v.id} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(violations).toEqual([]);

  // dragging the text on the preview moves it
  const before = await page.getByTestId("tpl-el-text").textContent();
  expect(before).toContain("1950");
  const box = await page.locator('[data-element="text"]').boundingBox();
  await page.mouse.move(box!.x + 5, box!.y + 5);
  await page.mouse.down();
  await page.mouse.move(box!.x + 60, box!.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.getByTestId("template-save").click();
  await expect.poll(async () => (await readFile(page, "templates/timeline-card/template.yaml")).match(/"text":\n(?:.*\n)*?\s+"x": ([\d.]+)/)?.[1]).not.toBe("128");

  // a slide from the template
  await page.goto("/#/project");
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("one");
  await page.getByTestId("kind-template").check();
  await expect(page.getByTestId("template-pick")).toContainText("A short history");
  await expect(page.getByTestId("template-pick-thumb").locator("img")).toBeVisible(); // the template's picture
  expect((await readFile(page, "templates/timeline-card/thumbnail.png")).length).toBeGreaterThan(100);
  await page.getByLabel("Search templates").fill("nothing like this");
  await expect(page.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
  await expect(page.getByText('No template matches')).toBeVisible();
  await page.getByLabel("Search templates").fill("flow dates");
  await page.getByRole("radio", { name: "Timeline card" }).check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/one$/);
  expect(await readFile(page, "01-S/01-P/one.svg")).toContain('fill="#ffffff"');
  expect((await readFile(page, "01-S/01-P/one.png")).length).toBeGreaterThan(100); // starts with the template's thumbnail
  const meta = JSON.parse(await readFile(page, "01-S/01-P/one.json"));
  expect(meta.props.map((p: { id: string }) => p.id)).toEqual(["box", "text"]);
  expect(meta.groups[0]).toMatchObject({ name: "1950", props: ["box", "text"] });

  await expect(page.getByText("Playback is blocked")).toHaveCount(0); // the slide is ready to present
  // every text is edited in place: double-clicking it on the canvas puts a box over it, on the Groups tab too
  await expect(page.getByRole("tab", { name: "Groups" })).toHaveAttribute("aria-selected", "true");
  const hit = page.locator('[data-prop-hit="text"]');
  const at = (await hit.boundingBox())!;
  await page.mouse.dblclick(at.x + at.width / 2, at.y + Math.min(at.height / 2, 8));
  const inPlace = page.getByTestId("inplace-text");
  await expect(inPlace).toBeFocused();
  await expect(inPlace).toHaveValue(/First computer/);
  const edBox = (await inPlace.boundingBox())!;
  expect(Math.abs(edBox.x - at.x)).toBeLessThan(30); // it sits over the text
  expect(Math.abs(edBox.y - at.y)).toBeLessThan(30);
  await inPlace.fill("1950\nThe first computer");
  await expect(page.locator('.diagram [data-dp-props] [data-prop-id="text"]')).toContainText(/1950.*The first/); // the slide changes as you type
  expect(await inPlace.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgba(0, 0, 0, 0)"); // nothing covers the card
  await page.keyboard.press("Escape");
  await expect(inPlace).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Groups" })).toHaveAttribute("aria-selected", "true"); // it never left the slide
  // dragging a corner of a text box changes its width, not the size of the letters
  const size = () => page.locator('.diagram [data-dp-props] [data-prop-id="text"] text').getAttribute("font-size");
  const fontBefore = await size();
  const corner = (await page.locator('[data-prop-handle="text:se"]').boundingBox())!;
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x + 120, corner.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("tab", { name: /^Props/ }).click();
  await expect.poll(async () => Number(await page.getByTestId("text-width").inputValue())).toBeGreaterThan(300);
  expect(await size()).toBe(fontBefore);
  // in the editor: the elements are props the author can reword and delete
  await page.getByRole("tab", { name: /^Props/ }).click(); // the edited text is still selected
  await page.getByTestId("prop-text").fill("1969\nFirst message");
  await page.getByTestId("prop-item-box").click();
  await page.getByTestId("delete-prop").click();
  await expect(page.getByTestId("prop-item-box")).toHaveCount(0);
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id=\"text\"]")).toContainText("1969");
});

test("a template with a transparent background makes a slide with nothing behind it", async ({ page }) => {
  await project(page);
  await page.goto("/#/templates");
  await page.getByRole("button", { name: "Create the first template" }).click();
  await page.getByLabel("Template name").fill("Clear");
  await page.getByLabel("Transparent background").check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("template-editor")).toBeVisible();
  await page.getByTestId("tpl-add-text").click();
  await page.getByTestId("template-save").click();
  await expect.poll(() => readFile(page, "templates/clear/template.yaml")).toContain('"background": "transparent"');
  await expect(page.getByLabel("Canvas background")).toBeDisabled();
  await expect(page.locator("[data-template-bg]")).toHaveAttribute("fill", "url(#tpl-check)");
  // turning it off gives a colour again
  await page.getByLabel("Transparent background").uncheck();
  await expect(page.getByLabel("Canvas background")).toBeEnabled();
  await page.getByLabel("Transparent background").check();

  await page.goto("/#/project");
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("one");
  await page.getByTestId("kind-template").check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/one$/);
  expect(await readFile(page, "01-S/01-P/one.svg")).toContain('fill="none"');
  await expect(page.getByText("need fixing")).toHaveCount(0);
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
});

test("a template can hold a triangle and a curved arrow, and a slide made from it keeps both", async ({ page }) => {
  await project(page);
  await page.goto("/#/templates");
  await page.getByRole("button", { name: "Create the first template" }).click();
  await page.getByLabel("Template name").fill("Shapes");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("template-editor")).toBeVisible();
  // a box becomes a triangle
  await page.getByTestId("tpl-add-box").click();
  await page.getByLabel("Shape", { exact: true }).selectOption("triangle");
  await expect(page.locator(".tpl-svg.big polygon")).toHaveCount(1);
  // a line becomes a curve (it needs a bend: three points)
  await page.getByRole("button", { name: "+ Line" }).click();
  await page.getByLabel("Curved line").check();
  await expect(page.locator('.tpl-svg.big [data-element^="line"] path').first()).toHaveAttribute("d", /./);
  await page.getByTestId("template-save").click();
  await expect.poll(() => readFile(page, "templates/shapes/template.yaml")).toContain('"form": "triangle"');
  const yaml = await readFile(page, "templates/shapes/template.yaml");
  expect(yaml).toContain('"smooth": true');

  // a slide from it
  await page.goto("/#/project");
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("one");
  await page.getByTestId("kind-template").check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/one$/);
  const meta = JSON.parse(await readFile(page, "01-S/01-P/one.json"));
  expect(meta.props.some((p: { kind: string; form?: string }) => p.kind === "shape" && p.form === "triangle")).toBe(true);
  expect(meta.props.some((p: { kind: string; smooth?: boolean }) => p.kind === "drawing" && p.smooth === true)).toBe(true);
  await expect(page.locator('.diagram [data-dp-props] polygon')).toHaveCount(1);
});

