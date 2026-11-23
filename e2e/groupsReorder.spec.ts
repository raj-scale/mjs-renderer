import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, clickKey, diskFiles, freshLibrary, groupNames, makeGroup, newPresentation, renameGroup, save, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

const names = groupNames;
const color = (page: Page, name: string) =>
  page.locator('[data-testid^="group-"]').filter({ has: page.locator(".gname", { hasText: new RegExp(`^${name}$`) }) }).evaluate((el) => (el as HTMLElement).style.getPropertyValue("--gc"));

async function threeGroups(page: Page) {
  await newPresentation(page, "reorder", "flowchart LR\n  A --> B --> C --> D");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await makeGroup(page, ["n:C", "e:L_B_C_0"]);
  await makeGroup(page, ["n:D", "e:L_C_D_0"]);
  await renameGroup(page, 1, "First");
  await renameGroup(page, 2, "Second");
  await renameGroup(page, 3, "Third");
}

test("drag a group card by its handle to a new position on the Groups tab", async ({ page }) => {
  await threeGroups(page);
  const colors = { First: await color(page, "First"), Second: await color(page, "Second"), Third: await color(page, "Third") };
  expect(new Set(Object.values(colors)).size).toBe(3);

  const handle = (await page.getByRole("button", { name: "Drag to reorder Third" }).boundingBox())!;
  const top = (await page.getByTestId("group-0").boundingBox())!;
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 5, handle.y - 30, { steps: 5 });
  await page.mouse.move(handle.x + 5, top.y + 5, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(["Third", "First", "Second"]);

  // numbers follow the new order, and each group keeps its own color
  await expect(page.getByLabel("Name of group 1")).toHaveValue("Third");
  expect(await color(page, "Third")).toBe(colors.Third);
  expect(await color(page, "First")).toBe(colors.First);
  expect(await color(page, "Second")).toBe(colors.Second);
});

test("keyboard: move a group down and up, and the order shows in the list and is saved", async ({ page }) => {
  await threeGroups(page);
  const move = async (handle: string, keys: string[]) => {
    await page.getByRole("button", { name: handle }).focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(150);
    for (const k of keys) {
      await page.keyboard.press(k);
      await page.waitForTimeout(150);
    }
    await page.keyboard.press("Space");
  };
  await move("Drag to reorder First", ["ArrowDown", "ArrowDown"]);
  await expect.poll(() => names(page)).toEqual(["Second", "Third", "First"]);
  await move("Drag to reorder First", ["ArrowUp"]);
  await expect.poll(() => names(page)).toEqual(["Second", "First", "Third"]);

  await expect(page.getByTestId("group-0")).toContainText(/1\.\s*Second/);
  await expect(page.getByTestId("group-1")).toContainText(/2\.\s*First/);
  await expect(page.getByTestId("group-2")).toContainText(/3\.\s*Third/);

  await save(page);
  const meta = JSON.parse((await diskFiles(page))["reorder.json"]);
  expect(meta.groups.map((g: { name: string }) => g.name)).toEqual(["Second", "First", "Third"]);
  expect(new Set(meta.groups.map((g: { color: string }) => g.color)).size).toBe(3);

  await page.reload();
  await expect.poll(() => names(page)).toEqual(["Second", "First", "Third"]);
});

test("the active group stays active and tinted after it is moved", async ({ page }) => {
  await threeGroups(page);
  await clickKey(page, "n:D"); // activates Third
  await expect(page.getByTestId("group-2")).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Drag to reorder Third" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect.poll(() => names(page)).toEqual(["Third", "First", "Second"]);
  await expect(page.getByTestId("group-0")).toHaveAttribute("aria-current", "true");
  const tinted = await page.evaluate(() => [...new Set([...document.querySelectorAll<SVGElement>(".diagram [data-active]")].map((e) => e.dataset.dpKey))].sort());
  expect(tinted).toEqual(["e:L_C_D_0", "n:D"]);
});

test("dragging does not rename, empty, or delete groups, and does not mark an untouched file as changed", async ({ page }) => {
  await seedPresentation(page, "old", SAMPLE, SAMPLE_GROUPS); // written without colors, like files from before this feature
  await page.getByRole("row", { name: /old/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByTestId("group-7")).toBeVisible();
  await expect(page.getByText("unsaved changes")).toHaveCount(0); // loading fills in colors without making the file look edited
  const colors = await page.locator('[data-testid^="group-"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue("--gc")));
  expect(new Set(colors).size).toBe(8);

  const before = await names(page);
  await page.getByRole("button", { name: "Drag to reorder Group 8" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  const after = await names(page);
  expect(after.slice().sort()).toEqual(before.slice().sort());
  expect(after[6]).toBe("Group 8");
  await expect(page.getByText("unsaved changes")).toBeVisible();
});
