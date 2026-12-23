import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

// The EDD teaching samples (Phase 47): each loads with no flow problems and plays to its last step; the flow also opens its map.
const ALL = ["edd-big-picture-1", "edd-big-picture-2", "edd-big-picture-3", "edd-big-picture-3-labels", "edd-big-picture-3-judges", "edd-big-picture-3-release"];
async function load(page: Page, open: string) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  for (const n of ALL) {
    await writeOnDisk(page, `${n}.mmd`, fs.readFileSync(`samples/${n}.mmd`, "utf8"));
    await writeOnDisk(page, `${n}.json`, fs.readFileSync(`samples/${n}.json`, "utf8"));
  }
  await page.goto(`/#/control/${open}`);
  await expect(page.getByTestId("flow-problems")).toHaveCount(0);
}
async function playOut(page: Page) {
  const next = page.getByRole("button", { name: /Next/ });
  const label = page.getByTestId("step-label");
  await expect(next).toBeEnabled({ timeout: 20000 });
  await expect(async () => {
    if (await next.isEnabled()) await next.click();
    const m = /Step (\d+) of (\d+)/.exec((await label.textContent()) ?? "");
    expect(m && m[1] === m[2]).toBeTruthy();
  }).toPass({ timeout: 120_000, intervals: [400] });
  return (await label.textContent())!;
}

for (const [name, steps] of [["edd-big-picture-1", 10], ["edd-big-picture-2", 7]] as const) {
  test(`${name} plays all ${steps} steps`, async ({ page }) => {
    await load(page, name);
    expect(await playOut(page)).toBe(`Step ${steps} of ${steps}`);
  });
}

test("edd-big-picture-3 is a flow of three pages that plays to the end and has a map", async ({ page }) => {
  await load(page, "edd-big-picture-3");
  await page.getByTestId("flow-map-toggle").click();
  await page.keyboard.press("Escape");
  // 5 host groups + 3 page groups + 6 groups on each page
  expect(await playOut(page)).toBe("Step 26 of 26");
});
