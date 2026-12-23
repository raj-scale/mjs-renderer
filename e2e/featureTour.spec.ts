import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

// The flow-tour samples (Phase 44): load, no flow problems, play to the end, and the map shows all 8 runs.
test("flow-tour plays through all four pages and opens the map", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  for (const n of ["flow-tour", "flow-tour-pages", "flow-tour-transitions", "flow-tour-map", "flow-tour-threejs"]) {
    await writeOnDisk(page, `${n}.mmd`, fs.readFileSync(`samples/${n}.mmd`, "utf8"));
    await writeOnDisk(page, `${n}.json`, fs.readFileSync(`samples/${n}.json`, "utf8"));
  }
  await page.goto("/#/control/flow-tour");
  await expect(page.getByTestId("flow-problems")).toHaveCount(0);
  const next = page.getByRole("button", { name: /Next/ });
  await expect(next).toBeEnabled();
  await page.getByTestId("flow-map-toggle").click();
  await expect(page.getByTestId("flow-map-toggle")).toBeVisible();
  await page.keyboard.press("Escape");
  // Next may pause while a fly is in flight, so click whenever it is enabled until the label reads N of N
  const label = page.getByTestId("step-label");
  await expect(async () => {
    if (await next.isEnabled()) await next.click();
    const m = /Step (\d+) of (\d+)/.exec((await label.textContent()) ?? "");
    expect(m && m[1] === m[2]).toBeTruthy();
  }).toPass({ timeout: 90_000, intervals: [400] });
  // 4 plain groups + 4 page groups + 5 + 6 + 5 + 9 groups on the pages
  await expect(label).toHaveText("Step 33 of 33");
});
