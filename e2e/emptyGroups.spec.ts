import { expect, test } from "@playwright/test";
import { freshLibrary, makeGroup, newPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "empty", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A"]);
  await makeGroup(page, ["n:B"]);
  await makeGroup(page, ["n:C"]);
});

/** Empties a group by removing its elements in the editor. */
async function empty(page: import("@playwright/test").Page, index: number) {
  await page.getByTestId(`group-${index}`).click();
  const remove = page.getByRole("button", { name: /^Remove .* from group$/ });
  while (await remove.count()) await remove.first().click();
}

test("an empty group can be deleted from its card, and all at once", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Delete empty groups/ })).toHaveCount(0); // none empty yet
  await empty(page, 0);
  await empty(page, 1);
  await expect(page.getByRole("button", { name: /Delete empty groups \(2\)/ })).toBeVisible();

  await page.getByRole("button", { name: "Delete empty group 1" }).click(); // the × on the card
  await expect(page.getByRole("button", { name: /Delete empty groups \(1\)/ })).toBeVisible();

  await page.getByRole("button", { name: /Delete empty groups/ }).click();
  await expect(page.getByTestId("group-0")).toBeVisible();
  await expect(page.getByTestId("group-1")).toHaveCount(0); // only the group with C is left
  await expect(page.getByRole("button", { name: /Delete empty group/ })).toHaveCount(0);
});

test("a new empty group asks for a name", async ({ page }) => {
  await page.getByRole("button", { name: "New empty group…" }).click();
  const dialog = page.getByRole("dialog", { name: "New empty group" });
  await expect(dialog.getByRole("textbox")).toHaveValue("Group 4"); // suggested name, selected
  await dialog.getByRole("textbox").fill("Rollback path");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("group-3")).toContainText("Rollback path");
  await expect(page.getByRole("button", { name: "Delete empty group 4" })).toBeVisible();

  await page.getByRole("button", { name: "New empty group…" }).click(); // Escape cancels
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("group-4")).toHaveCount(0);
});
