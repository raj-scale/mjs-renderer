import { expect, test } from "@playwright/test";
import { clickKey, freshLibrary, makeGroup, newPresentation } from "./helpers";

// Group 0: elements that are always visible (Phase 38), on a Mermaid presentation.
test("Group 0 holds an element outside the numbered groups", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "g0", "flowchart LR\n  A --> B --> C");
  await expect(page.getByRole("heading", { name: /Group 0: always visible/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add selection to Group 0 \(0\)/ })).toBeDisabled();

  await clickKey(page, "n:A");
  await page.getByRole("button", { name: /Add selection to Group 0 \(1\)/ }).click();
  await expect(page.getByTestId("base-item")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /Group 0: always visible \(1\)/ })).toBeVisible();

  // an element is in Group 0 or in a numbered group, never both
  await makeGroup(page, ["n:A"]);
  await expect(page.getByTestId("base-item")).toHaveCount(0);

  await clickKey(page, "n:B");
  await page.getByRole("button", { name: /Add selection to Group 0 \(1\)/ }).click();
  await page.getByRole("button", { name: /Stop keeping .* always visible/ }).click();
  await expect(page.getByTestId("base-item")).toHaveCount(0);
});
