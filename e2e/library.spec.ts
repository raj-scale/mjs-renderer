import { expect, test, type Page } from "@playwright/test";

// Headless Chromium cannot show the native folder picker, so it is replaced with an
// OPFS directory. OPFS handles are real FileSystemDirectoryHandles, so the app code
// path (handle in IndexedDB, queryPermission, createWritable, removeEntry) is the real one.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle("e2e-library", { create: true });
    };
  });
  await page.goto("/#/library");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
});

const files = (page: Page) =>
  page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const out: Record<string, string> = {};
    for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
      out[name] = await (await h.getFile()).text();
    }
    return out;
  });

test("choose folder, create, list, survive reload, adopt external file, delete", async ({ page }) => {
  await expect(page.getByText("Choose a folder to keep your presentations in")).toBeVisible();
  await page.getByRole("button", { name: "Choose library folder…" }).click();
  await expect(page.getByText("No presentations yet")).toBeVisible();

  // validation and creation
  await page.getByRole("button", { name: "New presentation" }).click();
  const input = page.getByLabel("Presentation name");
  await input.fill("bad/name");
  await expect(page.getByRole("alert").last()).toContainText("Use letters, digits");
  await expect(page.getByRole("button", { name: "Create" })).toBeDisabled();
  await input.fill("Checkout flow");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/#\/setup\/Checkout%20flow$/);

  // two plain files on disk
  const f = await files(page);
  expect(Object.keys(f).sort()).toEqual(["Checkout flow.json", "Checkout flow.mmd"]);
  expect(f["Checkout flow.mmd"]).toContain("flowchart TD");
  expect(JSON.parse(f["Checkout flow.json"]).formatVersion).toBe(1);

  // listed; names compare case-insensitively
  await page.goto("/#/library");
  await expect(page.getByRole("row", { name: /Checkout flow/ })).toContainText("flowchart");
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByLabel("Presentation name").fill("checkout FLOW");
  await expect(page.getByRole("alert").last()).toContainText("already exists");
  await page.getByRole("button", { name: "Cancel" }).click();

  // folder is remembered across a reload
  await page.reload();
  await expect(page.getByRole("row", { name: /Checkout flow/ })).toBeVisible();

  // a lone .mmd dropped into the folder is adopted on window focus
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const w = await (await dir.getFileHandle("existing.mmd", { create: true })).createWritable();
    await w.write("flowchart TD\n  X --> Y\n");
    await w.close();
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("row", { name: /existing/ })).toContainText("no groups yet");

  // delete asks first, names the files, and removes both
  await page.getByRole("row", { name: /Checkout flow/ }).getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText('Delete "Checkout flow"?');
  await expect(dialog).toContainText("permanently deletes");
  await expect(dialog).toContainText("Checkout flow.mmd");
  await expect(dialog).toContainText("Checkout flow.json");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(Object.keys(await files(page))).toContain("Checkout flow.mmd");

  await page.getByRole("row", { name: /Checkout flow/ }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByRole("row", { name: /Checkout flow/ })).toHaveCount(0);
  expect(Object.keys(await files(page))).toEqual(["existing.mmd"]);
});

test("shows a reconnect prompt when permission has lapsed", async ({ page }) => {
  await page.getByRole("button", { name: "Choose library folder…" }).click();
  await expect(page.getByText("No presentations yet")).toBeVisible();
  await page.evaluate(() => {
    FileSystemHandle.prototype.queryPermission = async () => "prompt";
    FileSystemHandle.prototype.requestPermission = async () => "granted";
  });
  // simulate a new session where the browser has dropped the grant
  await page.addInitScript(() => {
    FileSystemHandle.prototype.queryPermission = async () => "prompt";
    FileSystemHandle.prototype.requestPermission = async () => "granted";
  });
  await page.reload();
  await expect(page.getByText("needs your permission", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Reconnect to folder" }).click();
  await expect(page.getByText("No presentations yet")).toBeVisible();
});
