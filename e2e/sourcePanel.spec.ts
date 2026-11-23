import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, makeGroup, newPresentation, seedPresentation, sourceBox, writeOnDisk } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
});

const show = (page: Page) => page.getByRole("button", { name: "Show Mermaid source" });
const hide = (page: Page) => page.getByRole("button", { name: "Hide Mermaid source" });
const textarea = (page: Page) => page.getByLabel("Mermaid source", { exact: true });
const diagramWidth = async (page: Page) => Math.round((await page.locator(".diagram").boundingBox())!.width);

async function openEditor(page: Page) {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
}

test("the Mermaid source panel is collapsed when the edit screen opens, as a narrow rail with a toggle", async ({ page }) => {
  await openEditor(page);
  await expect(textarea(page)).toBeHidden();
  await expect(show(page)).toHaveAttribute("aria-expanded", "false");
  await expect(show(page)).toHaveAttribute("aria-controls", "mermaid-source");
  const rail = (await page.locator(".col.src").boundingBox())!;
  expect(rail.width).toBeLessThan(60);
  expect(rail.width).toBeGreaterThan(30);
  await expect(hide(page)).toHaveCount(0);
});

test("opening it shows the source, closing it hides it again, and the diagram gets the freed width", async ({ page }) => {
  await openEditor(page);
  const collapsed = await diagramWidth(page);

  await show(page).click();
  await expect(textarea(page)).toBeVisible();
  await expect(textarea(page)).toHaveValue(SAMPLE);
  await expect(hide(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => (await page.locator(".col.src").boundingBox())!.width).toBeGreaterThan(300);
  await expect.poll(() => diagramWidth(page)).toBeLessThan(collapsed - 250); // the source takes its width from the diagram
  expect((await textarea(page).boundingBox())!.height).toBeGreaterThan(300); // and uses the height of the column

  await hide(page).click();
  await expect(textarea(page)).toBeHidden();
  await expect.poll(() => diagramWidth(page)).toBe(collapsed); // all of it comes back
});

test("what was typed is kept when the panel is collapsed, and the diagram follows the edit", async ({ page }) => {
  await openEditor(page);
  const box = await sourceBox(page);
  await box.fill(SAMPLE + "    I --> J[J: Extra]\n");
  await expect(page.locator('.diagram [data-dp-key="n:J"]').first()).toBeAttached();
  await hide(page).click();
  await expect(page.getByText("need fixing")).toHaveCount(0);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped"); // the new node and its edge, still counted
  await show(page).click();
  await expect(textarea(page)).toHaveValue(SAMPLE + "    I --> J[J: Extra]\n");
});

test("it starts collapsed on every visit, whatever it was left as", async ({ page }) => {
  await openEditor(page);
  await show(page).click();
  await expect(textarea(page)).toBeVisible();
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await expect(textarea(page)).toBeHidden();
  await expect(show(page)).toBeVisible();
});

test("the counts and the playback note stay visible while the panel is collapsed", async ({ page }) => {
  await newPresentation(page, "counts", "flowchart LR\n  A --> B"); // typing the source opened the panel
  await hide(page).click();
  await makeGroup(page, ["n:A"]);
  await expect(textarea(page)).toBeHidden();
  await expect(page.getByText("1 group ·")).toBeVisible();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped");
  await expect(page.getByText("Playback is blocked")).toBeVisible();
});

test("a source error is shown above the diagram even with the panel collapsed, with a button that opens the source", async ({ page }) => {
  await newPresentation(page, "err", "flowchart LR\n  A --> B");
  await (await sourceBox(page)).fill("flowchart LR\n  A --> --> B");
  await hide(page).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText(/Parse error|Expecting|error/i);
  await expect(page.locator(".src-dot")).toBeVisible(); // and a red mark on the rail

  await alert.getByRole("button", { name: "Edit source" }).click();
  await expect(textarea(page)).toBeVisible();
  await expect(textarea(page)).toBeFocused(); // ready to fix it
  await expect(alert.getByRole("button", { name: "Edit source" })).toHaveCount(0); // no need for the button now
  await expect(page.getByRole("alert")).toHaveCount(1); // the error is shown once, never twice
  await textarea(page).fill("flowchart LR\n  A --> B");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a presentation whose source is already broken shows the error on opening, without opening the panel", async ({ page }) => {
  await writeOnDisk(page, "broken.mmd", "flowchart LR\n  A --> --> B\n");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("row", { name: /broken/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(textarea(page)).toBeHidden();
  await expect(page.locator(".src-dot")).toBeVisible();
});

test("the toggle works from the keyboard", async ({ page }) => {
  await openEditor(page);
  await show(page).focus();
  await page.keyboard.press("Enter");
  await expect(textarea(page)).toBeVisible();
  await hide(page).focus();
  await page.keyboard.press("Space");
  await expect(textarea(page)).toBeHidden();
});

test("the group editor and the diagram use the room: the editor is wider with the source collapsed", async ({ page }) => {
  await openEditor(page);
  await page.getByTestId("group-0").click();
  const collapsed = Math.round((await page.getByTestId("editor-panel").boundingBox())!.width);
  await show(page).click();
  await expect.poll(async () => Math.round((await page.getByTestId("editor-panel").boundingBox())!.width)).toBeLessThan(collapsed - 250);
});

test("axe finds nothing with the panel collapsed or expanded", async ({ page }) => {
  await openEditor(page);
  const scan = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(await scan()).toEqual([]);
  await show(page).click();
  await expect(textarea(page)).toBeVisible();
  expect(await scan()).toEqual([]);
});
