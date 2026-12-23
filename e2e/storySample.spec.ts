import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

// The shipped two-page flow (Phase 41.5): it loads, has no flow problems, and plays through both pages.
test("revenue-leakage-story plays through the scam page then the prevention page", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  for (const n of ["revenue-leakage", "revenue-leakage-prevention-with-ai", "revenue-leakage-story"]) {
    await writeOnDisk(page, `${n}.mmd`, fs.readFileSync(`samples/${n}.mmd`, "utf8"));
    await writeOnDisk(page, `${n}.json`, fs.readFileSync(`samples/${n}.json`, "utf8"));
  }
  await page.goto("/#/control/revenue-leakage-story");
  await expect(page.getByTestId("flow-problems")).toHaveCount(0);
  const next = page.getByRole("button", { name: /Next/ });
  await expect(next).toBeEnabled();
  // the host's own diagram is Group 0 (always visible), so: 2 page groups + 9 + 11 groups on the pages
  for (let i = 1; i <= 22; i++) {
    await next.click();
    await expect(page.getByTestId("step-label")).toHaveText(`Step ${i} of 22`);
  }
  await expect(next).toBeDisabled();
});
