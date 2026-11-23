import { expect, test, type Page } from "@playwright/test";
import { clickKey, freshLibrary, makeGroup, newPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "active", "flowchart LR\n  A --> B --> C --> D --> E");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]); // group 1 (blue)
  await makeGroup(page, ["n:C", "n:D", "e:L_B_C_0", "e:L_C_D_0"]); // group 2 (orange); E and D→E stay ungrouped
});

/** Keys of elements that currently carry the active-group tint. */
const tinted = (page: Page) =>
  page.evaluate(() => {
    const keys = new Set<string>();
    document.querySelectorAll<SVGElement>(".diagram [data-active]").forEach((e) => keys.add(e.dataset.dpKey!));
    return [...keys].sort();
  });

const fill = (page: Page, key: string) =>
  page.evaluate((k) => {
    const shape = document.querySelector(`.diagram g.node[data-dp-key="${k}"] rect`)!;
    return getComputedStyle(shape).fill;
  }, key);

test("a new group becomes active and only its elements are tinted", async ({ page }) => {
  expect(await tinted(page)).toEqual(["e:L_B_C_0", "e:L_C_D_0", "n:C", "n:D"]);
  await expect(page.getByTestId("group-1")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("group-0")).not.toHaveAttribute("aria-current", "true");
});

test("the tint is a lighter shade of the group's own color", async ({ page }) => {
  // group 2 is orange (#d97706). Its nodes are filled with a pale orange, not white and not the plain node fill.
  const orange = await fill(page, "n:C");
  const plain = await fill(page, "n:E"); // ungrouped, untinted
  expect(orange).not.toBe(plain);
  const [r, g, b] = (orange.match(/[\d.]+/g) ?? []).map(Number);
  const scale = orange.startsWith("color(") ? 1 : 255; // computed colour may be color(srgb 0-1) or rgb(0-255)
  const rgb = [r, g, b].map((v) => v / scale);
  expect(rgb[0]).toBeGreaterThan(rgb[1]); // still reads as orange: red above green
  expect(rgb[1]).toBeGreaterThan(rgb[2]); // green above blue
  expect(Math.min(...rgb)).toBeGreaterThan(0.6); // pale: every channel is light
  expect(Math.max(...rgb)).toBeLessThanOrEqual(1);
});

test("clicking a group card switches which group is tinted", async ({ page }) => {
  await page.getByTestId("group-0").click();
  expect(await tinted(page)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
  await expect(page.getByTestId("group-0")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("group-1")).not.toHaveAttribute("aria-current", "true");
  expect(await fill(page, "n:A")).not.toBe(await fill(page, "n:C")); // different group colors
});

test("clicking an element in the diagram activates its group; an ungrouped element clears it", async ({ page }) => {
  await clickKey(page, "n:A");
  expect(await tinted(page)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
  await clickKey(page, "e:L_C_D_0");
  expect(await tinted(page)).toEqual(["e:L_B_C_0", "e:L_C_D_0", "n:C", "n:D"]);
  await clickKey(page, "n:E"); // ungrouped
  expect(await tinted(page)).toEqual([]);
  await expect(page.locator('[data-testid^="group-"][aria-current="true"]')).toHaveCount(0);
});

test("a group can be chosen from the keyboard: focus its name in the list and press Enter", async ({ page }) => {
  await page.getByRole("button", { name: /^Edit group 1/ }).focus();
  await page.keyboard.press("Enter");
  expect(await tinted(page)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
  await expect(page.getByTestId("editor-panel")).toContainText("Group 1 of 2");
});

test("the tint is only shown on the Groups tab and returns when you come back", async ({ page }) => {
  expect((await tinted(page)).length).toBeGreaterThan(0);
  await page.getByRole("tab", { name: /References/ }).click();
  expect(await tinted(page)).toEqual([]);
  await page.getByRole("tab", { name: "Groups" }).click();
  expect(await tinted(page)).toEqual(["e:L_B_C_0", "e:L_C_D_0", "n:C", "n:D"]);
});

test("deleting the active group removes the tint", async ({ page }) => {
  await page.getByRole("button", { name: "Delete group 2" }).click();
  expect(await tinted(page)).toEqual([]);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("6 ungrouped"); // nodes C, D, E and edges B→C, C→D, D→E
});
