import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Diagram styles (Phase 50.6): the library screen, and choosing a style for a presentation and a slide.
async function project(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
    // a section with one presentation and one slide, written straight to disk
    const lib = await root.getDirectoryHandle("e2e-library", { create: true });
    const dir = await (await lib.getDirectoryHandle("01-S", { create: true })).getDirectoryHandle("01-P", { create: true });
    const put = async (n: string, t: string) => { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); };
    await put("intro.mmd", "flowchart TD\n  A([Start]) --> B{Ok?}\n  B -->|YES| C([End])\n");
    await put("intro.json", JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "animated", groups: [], references: [] }));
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

test("a built-in style is copied, edited with live checks, saved, and chosen for a presentation and a slide", async ({ page }) => {
  await project(page);
  await page.getByTestId("styles-link").click();
  await expect(page.getByTestId("styles-intro")).toBeVisible();

  // built in: read only, with a styled preview
  await page.getByRole("link", { name: /modern-dark-lime/ }).click();
  await expect(page.getByTestId("style-json")).toHaveAttribute("readonly", "");
  await expect(page.getByTestId("style-status")).toContainText("Valid");
  await expect(page.locator('[data-testid="style-preview"] svg.dp-styled')).toBeVisible();
  await page.getByRole("button", { name: "Copy into the project…" }).click();
  await page.getByLabel("Style name").fill("modern-dark-lime");
  await expect(page.getByRole("alert").first()).toContainText("already exists");
  await page.getByLabel("Style name").fill("Course brand");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/styles\/Course%20brand$/);
  expect(await readFile(page, "styles/Course brand.theme.json")).toContain('"name": "Course brand"');

  // a mistake is reported with its line, and cannot be saved
  const json = page.getByTestId("style-json");
  await json.fill('{\n  "schemaVersion": 1,\n  "meta": ,\n}');
  await expect(page.getByTestId("style-status")).toContainText("Not valid JSON");
  await expect(page.getByTestId("style-status")).toContainText("Line 3");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();

  // a small style that extends a built-in one
  await json.fill(JSON.stringify({ schemaVersion: 1, meta: { name: "Course brand", extends: "light-minimal" }, tokens: { color: { accent: "#FF8A1F" } } }, null, 2));
  await expect(page.getByTestId("style-status")).toContainText("Valid");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => readFile(page, "styles/Course brand.theme.json")).toContain("#FF8A1F");

  // the presentation takes it
  await page.goto("/#/project/01-S/01-P");
  await page.getByTestId("presentation-meta").locator("summary").click();
  await page.getByLabel("Presentation diagram style").selectOption("Course brand");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect.poll(() => readFile(page, "01-S/01-P/presentation.yaml")).toContain('style: "Course brand"');

  // a slide follows it until it says otherwise
  await page.goto("/#/p/01-S/01-P/setup/intro");
  await page.getByRole("tab", { name: "View" }).click();
  const picker = page.getByLabel("Diagram style for this slide");
  await expect(picker).toHaveValue("");
  await expect(picker.locator("option").first()).toHaveText("Same as presentation (Course brand)");
  await picker.selectOption("none");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  expect(await readFile(page, "01-S/01-P/intro.json")).toContain('"style": "none"');
  await picker.selectOption("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  expect(await readFile(page, "01-S/01-P/intro.json")).not.toContain("style");

  // deleting the style
  await page.goto("/#/styles/Course%20brand");
  await page.getByRole("button", { name: "Delete…" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByTestId("styles-intro")).toBeVisible();
  await expect(page.getByRole("link", { name: "Course brand" })).toHaveCount(0);
});

test("the styles screen has no accessibility violations", async ({ page }) => {
  await project(page);
  await page.goto("/#/styles/modern-dark-lime");
  await expect(page.locator('[data-testid="style-preview"] svg.dp-styled')).toBeVisible();
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});

// Phase 50.7: the style reaches the real screens.
test("a styled slide is drawn in its style on the setup, control and presentation screens, and `none` turns it off", async ({ page }) => {
  await project(page);
  await page.evaluate(async () => {
    const lib = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await (await lib.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (n: string, t: string) => { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); };
    await put("presentation.yaml", 'title: P\ndescription: ""\nstyle: modern-dark-lime\n');
    const src = "flowchart TD\n  A([Start]) --> B{Ok?}\n  B -->|YES| C([End])\n";
    const grp = { id: "g1", name: "One", notes: "", elements: ["n:A", "n:B"] };
    await put("intro.json", JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "instant", groups: [grp, { id: "g2", name: "Two", notes: "", elements: ["n:C", "e:L_B_C_0"] }, { id: "g3", name: "Three", notes: "", elements: ["e:L_A_B_0"] }], references: [] }));
    await put("plain.mmd", src);
    await put("plain.json", JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "instant", style: "none", groups: [grp], references: [] }));
  });
  await page.reload();
  await expect(page.getByTestId("project-home")).toBeVisible();

  // setup
  await page.goto("/#/p/01-S/01-P/setup/intro");
  await expect(page.locator(".diagram svg.dp-styled, [data-testid=diagram] svg.dp-styled").first()).toBeVisible();
  await page.goto("/#/p/01-S/01-P/setup/plain");
  await expect(page.locator("svg[data-dp-key], svg").first()).toBeVisible();
  await expect(page.locator("svg.dp-styled")).toHaveCount(0);

  // control and the presentation window
  await page.goto("/#/p/01-S/01-P/control/intro");
  await expect(page.locator("svg.dp-styled").first()).toBeVisible();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await expect(pres.locator("svg.dp-styled").first()).toBeVisible();
  await pres.close();
  await page.goto("/#/p/01-S/01-P/control/plain");
  await expect(page.locator("svg g.node [data-dp-key], svg [data-dp-key]").first()).toBeAttached();
  await expect(page.locator("svg.dp-styled")).toHaveCount(0);
});
