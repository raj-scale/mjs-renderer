import { expect, test } from "@playwright/test";
import { freshLibrary, seedPresentation } from "./helpers";

// Page groups (Phase 41.2 and 41.3): add them in the editor, edit them, and check what blocks playback.
const SRC = "flowchart LR\n  A --> B";
const GROUPS = [["n:A"], ["n:B", "e:L_A_B_0"]];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", SRC, GROUPS);
  await seedPresentation(page, "Host", SRC, GROUPS);
});

test("the Pages list adds a page group with the Add button, and it can be edited and removed", async ({ page }) => {
  await page.goto("/#/setup/Host");
  const item = page.getByTestId("page-item");
  await expect(item).toHaveCount(1); // not the presentation itself
  await expect(item).toContainText("Other");
  await page.getByRole("button", { name: "Add page group Other" }).click();
  await expect(page.getByTestId("group-2")).toContainText("page: Other");
  // the page editor opens, with the page and the effect
  await expect(page.getByLabel("Page", { exact: true })).toHaveValue("Other");
  await expect(page.getByLabel("Page effect")).toHaveValue("fade");
  await page.getByLabel("Page change seconds").fill("1.5");
  await page.getByLabel("Narration for Other").fill("Now the other page.");
  await page.getByRole("button", { name: "Delete group 3" }).click();
  await expect(page.getByTestId("group-2")).toHaveCount(0);
});

test("dragging a page into the list inserts it between groups", async ({ page }) => {
  await page.goto("/#/setup/Host");
  const item = page.getByTestId("page-item");
  const first = page.getByTestId("group-0");
  // drop on the top half of the first group: the page goes first
  await item.dragTo(first, { targetPosition: { x: 40, y: 3 } });
  await expect(page.getByTestId("group-0")).toContainText("page: Other");
  await expect(page.getByTestId("group-1")).not.toContainText("page: Other");
});

test("a page group is not an empty group, so Delete empty groups does not offer to remove it", async ({ page }) => {
  await page.goto("/#/setup/Host");
  await page.getByRole("button", { name: "Add page group Other" }).click();
  await expect(page.getByRole("button", { name: /Delete empty groups/ })).toHaveCount(0);
});

test("a page that is not in the library blocks Present and says why", async ({ page }) => {
  await page.goto("/#/setup/Host");
  await page.getByRole("button", { name: "Add page group Other" }).click();
  await expect(page.getByRole("button", { name: /Present/ })).toBeEnabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled(); // written
  // remove the page from the library
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    await dir.removeEntry("Other.mmd"); await dir.removeEntry("Other.json");
  });
  await page.reload();
  await expect(page.getByTestId("flow-issues")).toContainText('The page "Other" is not in the library');
  await expect(page.getByRole("button", { name: /Present/ })).toBeDisabled();
});

test("the control screen reads the pages and refuses a flow with a missing page", async ({ page }) => {
  await page.goto("/#/setup/Host");
  await page.getByRole("button", { name: "Add page group Other" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled(); // written
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("flow-problems")).toHaveCount(0);
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    await dir.removeEntry("Other.mmd"); await dir.removeEntry("Other.json");
  });
  await page.reload();
  await expect(page.getByTestId("flow-problems")).toContainText('"Other" is not in the library');
});

test("the New presentation dialog can add pages, in the order they are ticked", async ({ page }) => {
  await page.goto("/#/library");
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByLabel("Presentation name").fill("Flow");
  await page.getByLabel("Add page Other").check();
  await page.getByLabel("Add page Host").check();
  await expect(page.getByTestId("new-pages")).toContainText("Other (page 1)");
  await expect(page.getByTestId("new-pages")).toContainText("Host (page 2)");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/#\/setup\/Flow/);
  await expect(page.getByTestId("group-0")).toContainText("page: Other");
  await expect(page.getByTestId("group-1")).toContainText("page: Host");
});
