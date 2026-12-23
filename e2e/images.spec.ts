import { expect, test, type Page } from "@playwright/test";

// The shared image folder (Phase 51): two pickers in one page, the first answers with the project folder and the second with the image folder.
async function setup(page: Page) {
  await page.addInitScript(() => {
    let n = 0;
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(n++ === 0 ? "e2e-library" : "e2e-images", { create: true });
  });
  await page.goto("/#/project");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for (const n of ["e2e-library", "e2e-images"]) await root.removeEntry(n, { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-home")).toBeVisible();
}

const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

test("a shared image folder is connected, described, filled and searched", async ({ page }) => {
  await setup(page);
  await page.getByTestId("images-link").click();
  await page.getByRole("button", { name: "Choose image folder…" }).click();
  await expect(page.getByTestId("images-root")).toBeVisible();
  await page.getByRole("button", { name: "+ New folder" }).first().click();
  await page.getByLabel("Image folder name").fill("icons");
  await page.getByLabel("New folder description").fill("Flat icons");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("images-folder")).toBeVisible();
  await page.getByTestId("images-file").setInputFiles([
    { name: "db.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>') },
    { name: "dot.png", mimeType: "image/png", buffer: Buffer.from(png) },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") },
  ]);
  await expect(page.getByTestId("image-card")).toHaveCount(2);
  await expect(page.getByRole("alert").filter({ hasText: "notes.txt" })).toBeVisible();
  await page.getByRole("button", { name: "Image db.svg" }).click();
  await page.getByLabel("Image description").fill("A circle that stands for a database");
  await page.getByLabel("Image tags").fill("database, storage");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const read = (path: string) => page.evaluate(async (path) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-images");
    const parts = path.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
  }, path);
  await expect.poll(() => read("icons/images.yaml")).toContain('tags: ["database", "storage"]');
  await expect.poll(() => read("images.yaml")).toContain('"icons": "Flat icons"');
  // tags for the whole folder, set at the root
  await page.getByRole("link", { name: "All images" }).click();
  await page.getByLabel("Tags for all images").fill("shared");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => read("images.yaml")).toContain('tags: ["shared"]');
  // the project records which folder it uses, and the project search finds images
  await page.getByRole("link", { name: "← Project" }).click();
  await expect(page.getByTestId("images-status")).toContainText("e2e-images");
  await expect.poll(() => page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library")).getFileHandle("project.yaml")).getFile()).text())).toContain('images: "e2e-images"');
  await page.getByLabel("Search the project").fill("storage");
  await expect(page.getByTestId("search-hit")).toHaveCount(1);
  await expect(page.getByTestId("search-hit")).toContainText("db.svg");
  await page.getByLabel("Search the project").fill("shared");
  await expect(page.getByTestId("search-hit")).toHaveCount(2); // the tag on the whole folder reaches every image
});

test("a slide can use a shared icon; an SVG becomes a PNG in the slide's assets", async ({ page }) => {
  await setup(page);
  await page.getByTestId("images-link").click();
  await page.getByRole("button", { name: "Choose image folder…" }).click();
  await expect(page.getByTestId("images-root")).toBeVisible();
  await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-images");
    const icons = await root.getDirectoryHandle("icons", { create: true });
    const w = await (await icons.getFileHandle("db.svg", { create: true })).createWritable();
    await w.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>');
    await w.close();
  });
  await page.getByRole("link", { name: "← Project" }).click();
  await page.getByTestId("new-section").click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("one");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/one$/);
  await page.getByRole("tab", { name: "Insert" }).click();
  await page.getByRole("button", { name: "Shared image" }).click();
  await page.getByLabel("Search shared images").fill("db");
  await page.getByRole("button", { name: "Use icons/db.svg" }).click();
  await expect.poll(() => page.evaluate(async () => {
    const names: string[] = [];
    try {
      const dir = await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library")).getDirectoryHandle("01-S")).getDirectoryHandle("01-P")).getDirectoryHandle("one.assets");
      for await (const [n] of (dir as unknown as { entries(): AsyncIterable<[string]> }).entries()) names.push(n);
    } catch { /* not written yet */ }
    return names;
  })).toEqual(["db.png"]);
});
