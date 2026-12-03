import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { clickKey, diskFiles, freshLibrary, groupNames, makeGroup, newPresentation, renameGroup, save, selectGroup, writeNarration } from "./helpers";

const SRC = "flowchart LR\n  A --> B --> C --> D";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

async function threeGroups(page: Page) {
  await newPresentation(page, "ed", SRC);
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]); // group 1
  await makeGroup(page, ["n:C", "e:L_B_C_0"]); //        group 2
  await makeGroup(page, ["n:D", "e:L_C_D_0"]); //        group 3
  await renameGroup(page, 1, "Intro");
  await renameGroup(page, 2, "Middle");
  await renameGroup(page, 3, "Outro");
}

const editor = (page: Page) => page.getByTestId("editor-panel");
const narration = (page: Page) => page.getByRole("textbox", { name: /^Narration for/ });

/** Waits for the reveal transition (400 ms when animated) and asserts the element's computed opacity. */
const expectOpacity = (page: Page, key: string, value: "0" | "1") =>
  expect.poll(() => page.evaluate((k) => getComputedStyle(document.querySelector(`.diagram [data-dp-key="${k}"]`)!).opacity, key)).toBe(value);

test("there is no Sequence tab: just Groups, Props and References", async ({ page }) => {
  await threeGroups(page);
  await expect(page.locator(".col .tabs").getByRole("tab")).toHaveText([/^Groups$/, /^Props/, /^References/]);
  await expect(page.getByRole("tab", { name: "Sequence" })).toHaveCount(0);
});

test("the editor says what to do until a group is selected", async ({ page }) => {
  await newPresentation(page, "ed", SRC);
  await expect(editor(page)).toContainText("Select elements in the diagram and create a group");
  await makeGroup(page, ["n:A"]);
  await expect(narration(page)).toBeVisible(); // a new group opens in the editor straight away
  await clickKey(page, "n:D"); // an ungrouped element: nothing is being edited
  await expect(editor(page)).toContainText("Select a group in the list");
  await expect(narration(page)).toHaveCount(0);
});

test("the selected group opens in a large editor with a big narration box", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 2);
  await expect(editor(page)).toContainText("Group 2 of 3");
  await expect(page.getByLabel("Name of group 2")).toHaveValue("Middle");
  const box = (await narration(page).boundingBox())!;
  expect(box.width).toBeGreaterThan(400);
  expect(box.height).toBeGreaterThan(120);
  expect(await narration(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  // the diagram keeps a usable amount of room above it
  const diagram = (await page.locator(".diagram").boundingBox())!;
  expect(diagram.height).toBeGreaterThan(160);
  expect(diagram.y + diagram.height).toBeLessThanOrEqual((await editor(page).boundingBox())!.y + 2);
});

test("clicking an element in the diagram or a card in the list selects the group in the editor", async ({ page }) => {
  await threeGroups(page);
  await clickKey(page, "n:A");
  await expect(page.getByLabel("Name of group 1")).toHaveValue("Intro");
  await clickKey(page, "e:L_C_D_0");
  await expect(page.getByLabel("Name of group 3")).toHaveValue("Outro");
  await page.getByTestId("group-1").click();
  await expect(page.getByLabel("Name of group 2")).toHaveValue("Middle");
});

test("narration is written in the editor, shows a mark in the list, is saved per group, and survives reordering", async ({ page }) => {
  await threeGroups(page);
  await writeNarration(page, 1, "Welcome everyone.\nThis is where it starts.");
  await writeNarration(page, 3, "Wrap up.");
  await expect(page.getByTestId("group-0").getByLabel("Has narration")).toBeVisible();
  await expect(page.getByTestId("group-1").getByLabel("Has narration")).toHaveCount(0);
  await expect(page.getByTestId("group-2").getByLabel("Has narration")).toBeVisible();

  // move Outro to the top with the keyboard
  await page.getByRole("button", { name: "Drag to reorder Outro" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect.poll(() => groupNames(page)).toEqual(["Outro", "Intro", "Middle"]);
  await expect(narration(page)).toHaveValue("Wrap up."); // Outro is still the one being edited, with its own text

  await save(page);
  const meta = JSON.parse((await diskFiles(page))["ed.json"]);
  expect(meta.groups.map((g: { name: string; notes: string }) => [g.name, g.notes])).toEqual([
    ["Outro", "Wrap up."], ["Intro", "Welcome everyone.\nThis is where it starts."], ["Middle", ""],
  ]);

  await page.reload();
  await selectGroup(page, 2);
  await expect(narration(page)).toHaveValue("Welcome everyone.\nThis is where it starts.");
});

test("the editor lists the group's elements, and can remove one, add the selection, or delete the group", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  await expect(page.getByTestId("editor-elements")).toContainText("Elements (3)");
  await expect(page.getByTestId("editor-elements")).toContainText("A → B");

  await page.getByRole("button", { name: "Remove A → B from group" }).click();
  await expect(page.getByTestId("editor-elements")).toContainText("Elements (2)");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("1 ungrouped");

  await clickKey(page, "e:L_A_B_0"); // select the loose edge; this also stops editing
  await selectGroup(page, 1);
  await editor(page).getByRole("button", { name: "Add selection" }).click();
  await expect(page.getByTestId("editor-elements")).toContainText("Elements (3)");

  await editor(page).getByRole("button", { name: "Select elements" }).click();
  await expect(page.getByRole("button", { name: /Create group from selection \(3\)/ })).toBeVisible();

  await page.getByRole("button", { name: "Delete group 1" }).click();
  await expect(editor(page)).toContainText("Select a group in the list");
  await expect(page.getByTestId("group-0")).not.toContainText("Intro");
});

test("selecting a group shows the diagram up to its step, and the Show full diagram checkbox toggles between that and everything", async ({ page }) => {
  await threeGroups(page);
  await writeNarration(page, 1, "First words.");
  await writeNarration(page, 2, "Second words.");

  await selectGroup(page, 1);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");
  await expectOpacity(page, "n:A", "1");
  await expectOpacity(page, "e:L_A_B_0", "1");
  await expectOpacity(page, "n:C", "0");
  await expectOpacity(page, "n:D", "0");
  await expect(narration(page)).toHaveValue("First words.");

  await selectGroup(page, 2);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expectOpacity(page, "n:A", "1"); // earlier groups stay
  await expectOpacity(page, "n:C", "1");
  await expectOpacity(page, "n:D", "0"); // later ones are not there yet
  await expect(page.locator('.diagram [data-hit-for="e:L_C_D_0"]')).toHaveCSS("pointer-events", "none");

  const full = editor(page).getByRole("checkbox", { name: "Show full diagram" });
  await expect(editor(page).getByRole("button", { name: "Preview up to this step" })).toHaveCount(0); // replaced
  await expect(editor(page).getByRole("button", { name: "Show full diagram" })).toHaveCount(0); // and it is a checkbox, not a button
  await expect(full).not.toBeChecked(); // build-up view is showing

  await full.check();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
  await expectOpacity(page, "n:D", "1");
  await expect(full).toBeChecked();
  await expect(page.getByLabel("Name of group 2")).toHaveValue("Middle"); // the same group is still being edited
  await expect(narration(page)).toHaveValue("Second words.");

  await full.uncheck(); // and back: the diagram builds up to the selected group's step again
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expectOpacity(page, "n:D", "0");
  await expectOpacity(page, "n:C", "1");
  await expect(page.getByLabel("Name of group 2")).toHaveValue("Middle");

  await full.check(); // toggling any number of times works
  await expectOpacity(page, "n:D", "1");
  await full.uncheck();
  await expectOpacity(page, "n:D", "0");

  await selectGroup(page, 3); // choosing a group again goes back to the build-up view
  await expect(page.getByTestId("preview-step")).toHaveText("Step 3 of 3");
});

test("Prev and Next step through the build-up, moving the editor to each step's group", async ({ page }) => {
  await threeGroups(page);
  await writeNarration(page, 1, "First words.");
  await writeNarration(page, 2, "Second words.");
  await page.getByRole("checkbox", { name: "Show full diagram" }).check();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");

  await page.getByRole("button", { name: "Next ▶" }).click(); // from the full diagram, Next starts at step 1
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");
  await expect(narration(page)).toHaveValue("First words.");
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(narration(page)).toHaveValue("Second words.");
  await page.getByRole("button", { name: "◀ Prev" }).click();
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");
  await expect(page.getByTestId("group-0")).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByRole("button", { name: "Next ▶" })).toBeDisabled(); // at the last step
});

test("with the real mouse: elements that have not appeared yet cannot be clicked, until the full diagram is shown", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  await expectOpacity(page, "n:D", "0");
  const d = (await page.locator('.diagram [data-dp-key="n:D"]').first().boundingBox())!;
  await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2); // a real click where the hidden node D is
  await expect(page.getByTestId("group-0")).toHaveAttribute("aria-current", "true"); // nothing was picked
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");

  await page.getByRole("checkbox", { name: "Show full diagram" }).check();
  await expectOpacity(page, "n:D", "1");
  await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2); // now it can be clicked, and it belongs to group 3
  await expect(page.getByTestId("group-2")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("preview-step")).toHaveText("Step 3 of 3");
});

test("creating a group keeps the full diagram so the elements still to be grouped can be picked", async ({ page }) => {
  await newPresentation(page, "ed", SRC);
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
  await expectOpacity(page, "n:D", "1"); // still ungrouped, and still there
  const d = (await page.locator('.diagram [data-dp-key="n:D"]').first().boundingBox())!;
  await page.mouse.click(d.x + d.width / 2, d.y + d.height / 2);
  await expect(page.getByRole("button", { name: /Create group from selection \(1\)/ })).toBeVisible();
  await page.getByRole("button", { name: /Create group from selection/ }).click();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
  await expect(page.getByTestId("group-1")).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("checkbox", { name: "Show full diagram" })).toBeChecked(); // the checkbox shows the state
});

test("shift-clicking to build a selection does not change the step on screen", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 2);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  const a = (await page.locator('.diagram [data-dp-key="n:A"]').first().boundingBox())!;
  const c = (await page.locator('.diagram [data-dp-key="n:C"]').first().boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  await page.keyboard.up("Shift");
  await expect(page.getByRole("button", { name: /Create group from selection \(2\)/ })).toBeVisible();
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expect(page.getByTestId("group-1")).toHaveAttribute("aria-current", "true");
});

test("the checkbox always shows what is on screen: unchecked in the build-up, checked when everything is shown", async ({ page }) => {
  await threeGroups(page);
  const full = page.getByRole("checkbox", { name: "Show full diagram" });
  await selectGroup(page, 1);
  await expect(full).not.toBeChecked(); // choosing a group shows its build-up
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expect(full).not.toBeChecked();
  await full.check();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
  await page.getByRole("tab", { name: /References/ }).click(); // leaving the tab shows everything
  await page.getByRole("tab", { name: "Groups" }).click();
  await selectGroup(page, 3);
  await expect(full).not.toBeChecked();
  await page.getByRole("button", { name: "◀ Prev" }).click();
  await expect(full).not.toBeChecked();
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
  await expect(full).toBeEnabled(); // it can be toggled whenever a group is selected
});

test("deleting the group being edited returns to the full diagram", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");
  await page.getByRole("button", { name: "Delete group 1" }).click();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
  await expectOpacity(page, "n:D", "1");
});

test("moving the group being edited keeps the step on screen in line with its new place", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 1 of 3");
  await page.getByRole("button", { name: "Drag to reorder Intro" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect.poll(() => groupNames(page)).toEqual(["Middle", "Outro", "Intro"]);
  await expect(page.getByTestId("preview-step")).toHaveText("Step 3 of 3"); // Intro is now the last group
  await expect(page.getByLabel("Name of group 3")).toHaveValue("Intro");
});

test("leaving the Groups tab shows the full diagram, and coming back starts from it", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  await expectOpacity(page, "n:D", "0");
  await page.getByRole("tab", { name: /References/ }).click();
  await expectOpacity(page, "n:D", "1");
  await page.getByRole("tab", { name: "Groups" }).click();
  await expect(page.getByTestId("preview-step")).toHaveText("Full diagram");
});

test("the reveal style lives on the Groups tab, controls the build-up, and is saved", async ({ page }) => {
  await threeGroups(page);
  await selectGroup(page, 1);
  const transition = () => page.evaluate(() => (document.querySelector('.diagram [data-dp-key="n:C"]') as SVGElement).style.transition);
  expect(await transition()).toContain("opacity"); // animated by default
  await page.getByLabel("Reveal style").selectOption("instant");
  await expect.poll(transition).toBe("none");
  await save(page);
  expect(JSON.parse((await diskFiles(page))["ed.json"]).defaultRevealMode).toBe("instant");
});

test("the group's tint is shown in the build-up and in the full diagram", async ({ page }) => {
  await threeGroups(page);
  const tinted = () => page.evaluate(() => [...new Set([...document.querySelectorAll<SVGElement>(".diagram [data-active]")].map((e) => e.dataset.dpKey))].sort());
  await selectGroup(page, 2);
  expect(await tinted()).toEqual(["e:L_B_C_0", "n:C"]); // in step view
  await page.getByRole("checkbox", { name: "Show full diagram" }).check();
  expect(await tinted()).toEqual(["e:L_B_C_0", "n:C"]); // and with everything shown
  await selectGroup(page, 1);
  expect(await tinted()).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
});

test("axe finds nothing with a group open in the editor", async ({ page }) => {
  await threeGroups(page);
  await writeNarration(page, 2, "Some narration for the audit.");
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id}: ${x.help} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});
