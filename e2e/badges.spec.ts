import { test, expect } from "@playwright/test";
import { freshLibrary, seedPresentation, SAMPLE, SAMPLE_GROUPS } from "./helpers";

// Group numbers on diagram elements: each grouped element carries a badge with its group's step number.
test("elements show their group number and badges follow the preview", async ({ page }) => {
  await freshLibrary(page);
  await seedPresentation(page, "badges", SAMPLE, SAMPLE_GROUPS);
  await page.goto("/#/setup/badges");
  const badge =(key: string) => page.locator(`[data-badge-for="${key}"] text`);
  // a badge shows the item's number path: the group, then its place in the group (Phase 29)
  await expect(badge("n:A")).toHaveText(/^1\.\d+$/);
  await expect(badge("n:C")).toHaveText(/^2\.\d+$/);
  await expect(badge("e:L_G_I_0")).toHaveText(/^8\.\d+$/);
  await expect(page.locator("[data-badge-for]")).toHaveCount(SAMPLE_GROUPS.flat().length);
});

test("clicking a badge offers to remove the element from its group", async ({ page }) => {
  await freshLibrary(page);
  await seedPresentation(page, "badges2", SAMPLE, SAMPLE_GROUPS);
  await page.goto("/#/setup/badges2");
  const badge = (key: string) => page.locator(`[data-badge-for="${key}"]`);
  await badge("n:C").click();
  await expect(page.getByRole("menu")).toContainText("Group 2");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await badge("n:C").click();
  await page.getByRole("menuitem").click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(badge("n:C")).toHaveCount(0); // now ungrouped
  await expect(page.locator("[data-badge-for]")).toHaveCount(SAMPLE_GROUPS.flat().length - 1);
});

test("dragging an element or its badge onto a group card moves it to that group", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 }); // the group cards (below the Group 0 panel) must be on screen to be dropped on
  await freshLibrary(page);
  await seedPresentation(page, "badges3", SAMPLE, SAMPLE_GROUPS);
  await page.goto("/#/setup/badges3");
  await page.getByTestId("group-0").click();
  await page.getByRole("checkbox", { name: "Show full diagram" }).check();
  const drag = async (from: ReturnType<typeof page.locator>, card: string) => {
    await from.scrollIntoViewIfNeeded();
    const a = (await from.boundingBox())!;
    const b = (await page.getByTestId(card).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + 40, { steps: 3 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await expect(page.getByTestId(card)).toHaveAttribute("data-drop-target", "");
    await page.mouse.up();
  };
  const num = (key: string) => page.locator(`[data-badge-for="${key}"] text`);

  await drag(page.locator('.diagram [data-dp-key="n:B"] rect, .diagram [data-dp-key="n:B"] polygon').first(), "group-4"); // the element
  await expect(num("n:B")).toHaveText(/^5\.\d+$/);
  await expect(page.getByRole("menu")).toHaveCount(0);

  await drag(page.locator('[data-badge-for="n:E"]'), "group-0"); // its badge
  await expect(num("n:E")).toHaveText(/^1\.\d+$/);
  await expect(page.getByRole("menu")).toHaveCount(0);
});
