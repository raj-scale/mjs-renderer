import { expect, test } from "@playwright/test";
import { freshLibrary, newPresentation } from "./helpers";

test("the edit diagram zooms with the buttons and Ctrl/Cmd + wheel, and clicking still works zoomed", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "zoom", "flowchart LR\n  A --> B --> C");
  const svg = page.locator(".diagram-host svg").first();
  const level = page.getByTestId("diagram-zoom-level");
  const w0 = (await svg.boundingBox())!.width;
  await expect(level).toHaveText("100%");

  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(level).toHaveText("125%");
  expect((await svg.boundingBox())!.width).toBeCloseTo(w0 * 1.25, -1);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(level).toHaveText("80%");
  expect((await svg.boundingBox())!.width).toBeCloseTo(w0 * 0.8, -1);

  await page.locator(".diagram").evaluate((el) => el.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: -200, cancelable: true, bubbles: true })));
  await expect(level).not.toHaveText("80%");

  await level.click(); // back to fit
  await expect(level).toHaveText("100%");
  expect(Math.abs((await svg.boundingBox())!.width - w0)).toBeLessThan(2);

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.locator('g.node[data-dp-key="n:B"]').click(); // selecting still works while zoomed
  await expect(page.getByRole("button", { name: /Create group from selection \(1\)/ })).toBeVisible();
});
