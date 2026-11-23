import { expect, test } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, diskFiles, freshLibrary, makeGroup, newPresentation, removeOnDisk, save, seedPresentation, writeOnDisk, sourceBox } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

test("empty and unrecognised source get a plain explanation", async ({ page }) => {
  await newPresentation(page, "msgs", "flowchart LR\n  A --> B");
  await (await sourceBox(page)).fill("");
  await expect(page.getByRole("alert")).toContainText("The diagram is empty");
  await (await sourceBox(page)).fill("hello there");
  await expect(page.getByRole("alert")).toContainText("isn't recognised as a Mermaid diagram");
  await expect(page.getByRole("alert")).not.toContainText("No diagram type detected");
  await expect(page.locator('.diagram [data-dp-key="n:A"]').first()).toBeVisible(); // last good render stays
});

test("files deleted outside the app: offer to recreate them, or keep editing", async ({ page }) => {
  await newPresentation(page, "vanish", "flowchart LR\n  A --> B");
  await save(page);
  await makeGroup(page, ["n:A"]);
  await removeOnDisk(page, "vanish.mmd");
  await removeOnDisk(page, "vanish.json");

  await page.getByRole("button", { name: "Save" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("no longer in the library folder");
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByText("unsaved changes")).toBeVisible();
  expect(Object.keys(await diskFiles(page))).toEqual([]);

  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Recreate files" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  const files = await diskFiles(page);
  expect(Object.keys(files).sort()).toEqual(["vanish.json", "vanish.mmd"]);
  expect(JSON.parse(files["vanish.json"]).groups).toHaveLength(1);
});

test("metadata broken outside the app is reported, never overwritten, and can still be deleted", async ({ page }) => {
  await seedPresentation(page, "broken", SAMPLE, SAMPLE_GROUPS);
  await writeOnDisk(page, "broken.json", "{ this is not json");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  const row = page.getByRole("row", { name: /broken/ });
  await expect(row).toContainText("Not valid JSON.");
  await expect(row.getByRole("button", { name: "Edit" })).toBeDisabled();
  await expect(row.getByRole("button", { name: "Present" })).toBeDisabled();

  await page.goto("/#/control/broken");
  await expect(page.getByRole("alert")).toContainText("Not valid JSON.");
  expect((await diskFiles(page))["broken.json"]).toBe("{ this is not json");

  await page.goto("/#/library");
  await page.getByRole("row", { name: /broken/ }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByRole("row", { name: /broken/ })).toHaveCount(0);
  expect(Object.keys(await diskFiles(page))).toEqual([]);
});

test("a newer-format metadata file is flagged as such", async ({ page }) => {
  await seedPresentation(page, "future", SAMPLE, SAMPLE_GROUPS);
  const meta = JSON.parse((await diskFiles(page))["future.json"]);
  await writeOnDisk(page, "future.json", JSON.stringify({ ...meta, formatVersion: 2 }));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("row", { name: /future/ })).toContainText("Unknown format version");
});

test("reload from disk after the files changed underneath the editor", async ({ page }) => {
  await newPresentation(page, "reload", "flowchart LR\n  A --> B");
  await save(page);
  await makeGroup(page, ["n:A"]);
  await writeOnDisk(page, "reload.mmd", "flowchart LR\n  X --> Y\n");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toContainText("changed outside the app");
  await page.getByRole("button", { name: "Reload from disk" }).click();
  await expect(await sourceBox(page)).toHaveValue("flowchart LR\n  X --> Y\n");
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  await expect(page.getByText("0 groups")).toBeVisible();
});

test("dialogs trap focus, close on Escape, and give focus back", async ({ page }) => {
  await seedPresentation(page, "dlg", SAMPLE, SAMPLE_GROUPS);
  const del = page.getByRole("row", { name: /dlg/ }).getByRole("button", { name: "Delete" });
  await del.focus();
  await del.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog).toBeFocused();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(del).toBeFocused();
  expect(Object.keys(await diskFiles(page))).toContain("dlg.mmd"); // Escape did not delete
});
