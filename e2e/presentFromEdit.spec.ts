import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, diskFiles, freshLibrary, makeGroup, newPresentation, seedPresentation, writeNarration, writeOnDisk } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
});

async function edit(page: Page) {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
}
const presentButton = (page: Page) => page.getByRole("button", { name: "Present ▶" });
const prompt = (page: Page) => page.getByRole("dialog", { name: "Save your changes before presenting?" });
const narrationText = (n: number) => `Say this at step ${n}.`;

test("the Present button is enabled only when the presentation can be played, and says why not", async ({ page }) => {
  await edit(page);
  await expect(presentButton(page)).toBeEnabled();

  await page.goto("/#/library");
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByLabel("Presentation name").fill("empty");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await expect(presentButton(page)).toBeDisabled();
  await expect(presentButton(page)).toHaveAttribute("title", "Create groups first");

  await makeGroup(page, ["n:A"]); // some elements are still ungrouped
  await expect(presentButton(page)).toBeDisabled();
  await expect(presentButton(page)).toHaveAttribute("title", /every element must be in a group/);
});

test("with nothing unsaved, one click opens the control screen and the presentation window", async ({ page }) => {
  await edit(page);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), presentButton(page).click()]);
  await expect(prompt(page)).toHaveCount(0); // nothing to ask about
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(page.getByTestId("window-status")).toHaveText("Presentation window open"); // the control screen knows about it
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("narration")).toContainText(narrationText(1));
  await expect.poll(async () => (await pres.evaluate(() => [...document.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").length))).toBeGreaterThan(0);
});

test("the button works from the keyboard", async ({ page }) => {
  await edit(page);
  await presentButton(page).focus();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.keyboard.press("Enter")]);
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(pres.getByTestId("presentation")).toBeVisible();
});

test("with unsaved changes it asks first, and Cancel (or Escape) stays in the editor with everything intact", async ({ page }) => {
  await edit(page);
  await writeNarration(page, 1, "EDITED NARRATION");
  await expect(page.getByText("unsaved changes")).toBeVisible();

  await presentButton(page).click();
  await expect(prompt(page)).toContainText("saved on disk");
  await expect(prompt(page).getByRole("button", { name: "Save and present" })).toBeVisible();
  await expect(prompt(page).getByRole("button", { name: "Discard changes and present" })).toBeVisible();
  await prompt(page).getByRole("button", { name: "Cancel" }).click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#\/setup\/sample/);
  await expect(page.getByRole("textbox", { name: /^Narration for/ })).toHaveValue("EDITED NARRATION");
  await expect(page.getByText("unsaved changes")).toBeVisible();

  await presentButton(page).click();
  await expect(prompt(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(prompt(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(page.context().pages()).toHaveLength(1); // nothing was opened
  expect((JSON.parse((await diskFiles(page))["sample.json"]).groups[0].notes)).toBe(narrationText(1)); // and nothing saved
});

test("Save and present saves, then presents the new version", async ({ page }) => {
  await edit(page);
  await writeNarration(page, 1, "EDITED NARRATION");
  await presentButton(page).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), prompt(page).getByRole("button", { name: "Save and present" }).click()]);
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(page.getByRole("dialog")).toHaveCount(0); // no second "unsaved changes" prompt
  expect(JSON.parse((await diskFiles(page))["sample.json"]).groups[0].notes).toBe("EDITED NARRATION");
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("narration")).toContainText("EDITED NARRATION");
});

test("Discard changes and present shows the saved version and drops the edits, without a second prompt", async ({ page }) => {
  await edit(page);
  await writeNarration(page, 1, "EDITED NARRATION");
  await presentButton(page).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), prompt(page).getByRole("button", { name: "Discard changes and present" }).click()]);
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(JSON.parse((await diskFiles(page))["sample.json"]).groups[0].notes).toBe(narrationText(1)); // the file is as it was
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("narration")).toContainText(narrationText(1));
  await expect(page.getByTestId("narration")).not.toContainText("EDITED NARRATION");
  // going back to the editor shows the saved text, not the discarded edit
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await page.getByTestId("group-0").click();
  await expect(page.getByRole("textbox", { name: /^Narration for/ })).toHaveValue(narrationText(1));
});

test("if the files changed on disk, Save and present asks what to do and presents nothing, leaving no stray window", async ({ page }) => {
  await edit(page);
  await writeNarration(page, 1, "EDITED NARRATION");
  await writeOnDisk(page, "sample.mmd", SAMPLE + "\n"); // changed outside the app
  await presentButton(page).click();
  await prompt(page).getByRole("button", { name: "Save and present" }).click();
  await expect(prompt(page)).toHaveCount(0); // the question is closed as soon as it is answered
  await expect(page.getByRole("dialog")).toHaveCount(1); // and only the conflict dialog is left
  await expect(page.getByRole("dialog", { name: "Files changed on disk" })).toContainText("changed outside the app");
  await expect(page).toHaveURL(/#\/setup\/sample/); // still in the editor
  await page.waitForTimeout(600);
  expect(page.context().pages()).toHaveLength(1); // the window opened for the click was closed again
  await expect(page.getByRole("textbox", { name: /^Narration for/ })).toHaveValue("EDITED NARRATION");
});

test("an already open presentation window is brought forward, not reloaded", async ({ page }) => {
  await edit(page);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), presentButton(page).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.evaluate(() => ((window as unknown as { __mark: number }).__mark = 42)); // would vanish if the window reloaded

  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await presentButton(page).click();
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(page.getByTestId("window-status")).toHaveText("Presentation window open");
  expect(page.context().pages()).toHaveLength(2); // no second presentation window
  expect(await pres.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(42);
});

test("the control screen's own button also reuses the open window instead of reloading it", async ({ page }) => {
  await edit(page);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), presentButton(page).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.evaluate(() => ((window as unknown as { __mark: number }).__mark = 7));
  await page.getByRole("button", { name: "Focus presentation window" }).click();
  await page.waitForTimeout(500);
  expect(await pres.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(7);
  expect(page.context().pages()).toHaveLength(2);
});

test("a brand new presentation can be presented as soon as it is grouped, and the prompt explains itself accessibly", async ({ page }) => {
  await newPresentation(page, "fresh", "flowchart LR\n  A --> B");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await expect(presentButton(page)).toBeEnabled();
  await presentButton(page).click(); // never saved, so there are unsaved changes
  await expect(prompt(page)).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id}: ${x.help} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), prompt(page).getByRole("button", { name: "Save and present" }).click()]);
  await expect(page).toHaveURL(/#\/control\/fresh/);
  await expect(pres.getByTestId("presentation")).toBeVisible();
});
