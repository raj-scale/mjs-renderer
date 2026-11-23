import { expect, test } from "@playwright/test";
import { diskFiles, freshLibrary, makeGroup, newPresentation, renameGroup, save, shownKeys, writeNarration } from "./helpers";

// One pass through the whole product using only the UI: paste, group, sequence, narrate, reference,
// save, present on two windows, then delete.
test("paste a diagram, build the presentation, present it, and delete it", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);

  const source = [
    "flowchart LR",
    "  A([Start]) --> B[Check]   # group-1",
    "  B --> C([Done])           # group-2",
  ].join("\n");
  await newPresentation(page, "Onboarding", source);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("5 ungrouped"); // 3 nodes + 2 edges, # comments ignored

  // group in the "wrong" order, then fix the sequence by keyboard
  await makeGroup(page, ["n:C", "e:L_B_C_0"]);
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  await renameGroup(page, 1, "Finish");
  await renameGroup(page, 2, "Begin");

  await page.getByRole("button", { name: "Drag to reorder Begin" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect(page.getByTestId("group-0")).toContainText("Begin");
  await writeNarration(page, 1, "We start here and check the input."); // opens the group in the editor
  await writeNarration(page, 2, "Then we are done.");

  await page.getByRole("tab", { name: "References" }).click();
  await page.getByLabel("Reference label").fill("Spec");
  await page.getByLabel("Reference URL").fill("https://example.com/spec");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await save(page);
  const files = await diskFiles(page);
  expect(files["Onboarding.mmd"]).toBe(source); // the file keeps the original text, including # comments
  expect(JSON.parse(files["Onboarding.json"]).groups.map((g: { name: string }) => g.name)).toEqual(["Begin", "Finish"]);

  // present
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /Onboarding/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Open presentation window" }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();

  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("narration")).toContainText("We start here and check the input.");
  await expect.poll(() => shownKeys(pres)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("narration")).toContainText("Then we are done.");
  await expect.poll(() => shownKeys(pres)).toEqual(["e:L_A_B_0", "e:L_B_C_0", "n:A", "n:B", "n:C"]);
  await expect(page.getByRole("link", { name: "Spec" })).toHaveAttribute("href", "https://example.com/spec");
  await pres.close();

  // delete it
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /Onboarding/ }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByText("No presentations yet")).toBeVisible();
  expect(Object.keys(await diskFiles(page))).toEqual([]);
});
