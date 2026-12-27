import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Phase 72: write a story file in the app.
async function freshProject(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
  await page.getByRole("button", { name: "+ New section" }).first().click();
  await page.getByLabel("Section name").fill("Lessons");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons$/);
}
async function readFile(page: Page, path: string) {
  return page.evaluate(async (path) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const parts = path.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
  }, path);
}

test("write a story in the editor, save it, and open it again", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("new-story").click();
  await page.getByLabel("Story title").fill("Set the stage");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);
  await expect(page.getByTestId("story-editor")).toBeVisible();

  const episode = page.getByTestId("story-episode");
  await episode.click();
  await page.keyboard.type("The learner sees ");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type("the portal");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type(".");

  await page.getByLabel("Scene 1 title").fill("The portal today");
  await page.getByRole("button", { name: "Add a page to scene 1" }).click();
  await page.getByLabel("Page 1.1 title").fill("Customers");
  const click1 = page.getByLabel("Page 1.1 click 1", { exact: true });
  await click1.click();
  await page.keyboard.type("Customers use the portal UI");
  await page.keyboard.press("Enter");
  await page.getByLabel("Page 1.1 click 2", { exact: true }).click();
  await page.keyboard.type("The UI connects to the web app");
  await page.getByLabel("Page 1.1 footnote", { exact: true }).click();
  await page.keyboard.type("Source: WANDS");

  await expect(page.getByTestId("story-save")).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toHaveText("Saved");
  await expect(page.getByTestId("story-save")).toBeDisabled();

  const text = await readFile(page, "01-Lessons/01-Set-the-stage.story.md");
  expect(text).toContain("# Title\nSet the stage");
  expect(text).toContain("# Name\n01-Set-the-stage");
  expect(text).toContain("# Episode\nThe learner sees **the portal**.");
  expect(text).toContain("## Scene 1: The portal today");
  expect(text).toContain("#### Page 1.1: Customers\n**On screen**\n* Customers use the portal UI\n* The UI connects to the web app");
  expect(text).toContain("**Footnote**\nSource: WANDS");

  await page.reload();
  await expect(page.getByTestId("story-episode")).toContainText("The learner sees the portal.");
  await expect(page.getByTestId("story-episode").locator("b")).toHaveText("the portal");
  await expect(page.getByLabel("Page 1.1 click 2", { exact: true })).toContainText("The UI connects to the web app");

  // the section lists it, and the presentation of the same name is not built yet
  await page.goto("/#/project/01-Lessons");
  await expect(page.getByTestId("item-01-Set-the-stage")).toContainText("Not built yet");
});

test("scenes and clicks can be moved and removed", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("new-story").click();
  await page.getByLabel("Story title").fill("Order");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Scene 1 title").fill("First");
  await page.getByTestId("add-scene").click();
  await page.getByLabel("Scene 2 title").fill("Second");
  await page.getByRole("button", { name: "Move scene 2 up" }).click();
  await expect(page.getByLabel("Scene 1 title")).toHaveValue("Second");
  await page.getByRole("button", { name: "Delete scene 2" }).click();
  await expect(page.getByLabel("Scene 2 title")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toHaveText("Saved");
  expect(await readFile(page, "01-Lessons/01-Order.story.md")).toContain("## Scene 1: Second");
});

test("leaving with unsaved changes asks first", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("new-story").click();
  await page.getByLabel("Story title").fill("Guard");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Scene 1 title").fill("Changed");
  await page.getByRole("link", { name: "01-Lessons" }).click();
  await expect(page.getByRole("dialog", { name: "Unsaved changes" })).toBeVisible();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons$/);
});

test("a story can be started from the section's top and from the sidebar", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("section-new-story").click();
  await page.getByLabel("Story title").fill("From the top");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-From-the-top$/);
  await page.goto("/#/project/01-Lessons");
  await page.getByTestId("tree-new-story-01-Lessons").click();
  await page.getByLabel("Story title").fill("From the side");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/02-From-the-side$/);
});

test("a story can be deleted, and its presentation folder is left alone", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("section-new-story").click();
  await page.getByLabel("Story title").fill("Doomed");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Scene 1 title").fill("unsaved edit");
  await page.getByTestId("story-delete").click();
  await expect(page.getByRole("dialog", { name: /Delete story/ })).toContainText("01-Doomed.story.md");
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons$/);
  await expect(page.getByTestId("item-01-Doomed")).toHaveCount(0);
  await expect(page.getByTestId("section-items")).toHaveCount(0);
  await expect(readFile(page, "01-Lessons/01-Doomed.story.md")).rejects.toThrow();
});

test("the presentation page opens the story the presentation was built from", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("section-new-story").click();
  await page.getByLabel("Story title").fill("Set the stage");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);
  await page.goto("/#/project/01-Lessons");
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("Set the stage");
  await page.getByLabel("Presentation number").fill("1");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons\/01-Set-the-stage$/);
  await page.getByTestId("open-story").click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);
  await expect(page.getByTestId("story-editor")).toBeVisible();
});

test("each page shows its slide's thumbnail, or a TBD picture while the slide is not made", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("new-story").click();
  await page.getByLabel("Story title").fill("Set the stage");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);
  await page.getByLabel("Scene 1 title").fill("Scene");
  await page.getByRole("button", { name: "Add a page to scene 1" }).click();
  await page.getByLabel("Page 1.1 title").fill("Customers");
  await expect(page.getByTestId("page-thumb-1-1").getByRole("img", { name: /not created yet/ })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toHaveText("Saved");

  // the presentation is built: a slide named after the page
  const dirp = "samples/sample-project/01-test/03-call-center-data-analysis/00-title";
  const svg = fs.readFileSync(`${dirp}.svg`, "utf8"), json = fs.readFileSync(`${dirp}.json`, "utf8");
  await page.evaluate(async ({ svg, json }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-Lessons")).getDirectoryHandle("01-Set-the-stage", { create: true });
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    await put("01-customers.svg", svg); await put("01-customers.json", json);
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["01-customers"] }));
  }, { svg, json });
  await page.reload();
  await expect(page.getByTestId("page-thumb-1-1").locator("img")).toBeVisible({ timeout: 10000 });
  await expect(page.getByLabel("Slide for page 1.1")).toHaveValue("");
  // a click enlarges the thumbnail so it can be read
  await page.getByRole("button", { name: "Enlarge slide 01-customers" }).click();
  const big = page.getByRole("img", { name: /01-customers, large/ });
  await expect(big).toBeVisible();
  expect((await big.boundingBox())!.width).toBeGreaterThan(600);
  const dialog = page.getByRole("dialog");
  const [d, i] = [await dialog.boundingBox(), await big.boundingBox()];
  expect(i!.x).toBeGreaterThanOrEqual(d!.x - 1);
  expect(i!.x + i!.width).toBeLessThanOrEqual(d!.x + d!.width + 1); // the picture is inside its dialog
  await page.keyboard.press("Escape");
  await expect(big).toHaveCount(0);
  await expect(page.getByLabel("Slide for page 1.1").locator("option").first()).toHaveText("Auto: 01-customers");

  // the story and its presentation are one box on the section page, with both ways in
  await page.goto("/#/project/01-Lessons");
  const box = page.getByTestId("item-01-Set-the-stage");
  await expect(box).toHaveCount(1);
  await expect(box).toContainText("1 slide");
  await expect(page.getByTestId("section-items").locator("li")).toHaveCount(1);
  await box.getByTestId("open-presentation-01-Set-the-stage").click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons\/01-Set-the-stage$/);
  await page.goBack();
  await box.getByTestId("open-story-01-Set-the-stage").click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);

  // the project home shows the same boxes (no section cards)
  await page.goto("/#/project");
  await expect(page.getByTestId("section-card")).toHaveCount(0);
  const home = page.getByTestId("project-items").getByTestId("item-01-Set-the-stage");
  await expect(home).toContainText("Set the stage");
  await expect(home.getByTestId("open-story-01-Set-the-stage")).toBeVisible();
  await home.getByTestId("open-presentation-01-Set-the-stage").click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons\/01-Set-the-stage$/);
});

test("a scene can have walkthroughs: add one, and accept or decline one the AI suggested", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("new-story").click();
  await page.getByLabel("Story title").fill("Set the stage");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/story\/01-Lessons\/01-Set-the-stage$/);
  await page.getByLabel("Scene 1 title").fill("Scene");
  await page.getByRole("button", { name: "Add a walkthrough to scene 1" }).click();
  await page.getByLabel("Walkthrough 1.1 title").fill("The notebook");
  await page.getByLabel("Walkthrough 1.1 description", { exact: true }).click();
  await page.keyboard.type("Show how the numbers are made.");
  await page.getByLabel("Walkthrough 1.1 objective 1", { exact: true }).click();
  await page.keyboard.type("Run the notebook");
  await page.getByLabel("Walkthrough 1.1 reference 1", { exact: true }).click();
  await page.keyboard.type("Notebook 01");
  await page.keyboard.press("Enter");
  await page.getByLabel("Walkthrough 1.1 reference 2", { exact: true }).click();
  await page.keyboard.type("The call table");
  await expect(page.getByTestId("walk-thumb-1.1").getByRole("img", { name: /not created yet/ })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toHaveText("Saved");
  const file = await readFile(page, "01-Lessons/01-Set-the-stage.story.md");
  expect(file).toContain("#### Walkthrough 1.1: The notebook");
  expect(file).toContain("**Description**\nShow how the numbers are made.");
  expect(file).toContain("**Objectives**\n* Run the notebook");
  expect(file).toContain("**References**\n* Notebook 01\n* The call table");
  expect(file).not.toContain("**Suggested**");

  // the AI suggests one: it is marked until the instructor accepts it, and declining removes it
  await page.evaluate(async (add) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await dir.getDirectoryHandle("01-Lessons");
    const f = await dir.getFileHandle("01-Set-the-stage.story.md");
    const text = await (await f.getFile()).text();
    const w = await f.createWritable(); await w.write(text.trimEnd() + "\n\n" + add); await w.close();
  }, "#### Walkthrough 1.2: The dashboard\n**Description**\nShow the live numbers.\n\n**Objectives**\n* Read a chart\n\n**References**\n* Dashboard\n\n**Suggested**\n");
  await page.reload();
  await expect(page.getByTestId("walk-suggested-1.2")).toBeVisible();
  await expect(page.getByTestId("walk-suggested-1.1")).toHaveCount(0);
  await page.getByRole("button", { name: "Accept walkthrough 1.2" }).click();
  await expect(page.getByTestId("walk-suggested-1.2")).toHaveCount(0);
  await expect(page.getByTestId("story-save")).toBeEnabled();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("status")).toHaveText("Saved");
  expect(await readFile(page, "01-Lessons/01-Set-the-stage.story.md")).not.toContain("**Suggested**");
  await page.getByRole("button", { name: "Delete walkthrough 1.2" }).click();
  await expect(page.getByTestId("walkthrough-1.2")).toHaveCount(0);
});
