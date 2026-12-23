import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Animated templates (Phase 53): the library tags them, and a slide made from one plays its motion step by step.
async function project(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  const files: Record<string, string> = {};
  const gauge = "samples/project/templates/EDv3/ED3-metric-gauge";
  for (const f of fs.readdirSync(gauge)) files[`EDv3/ED3-metric-gauge/${f}`] = fs.readFileSync(path.join(gauge, f)).toString("base64");
  files["ED-big-statement/template.yaml"] = fs.readFileSync("samples/project/templates/EDv1/ED-big-statement/template.yaml").toString("base64");
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
    const lib = await root.getDirectoryHandle("e2e-library", { create: true });
    let dir = await lib.getDirectoryHandle("templates", { create: true });
    for (const [p, b64] of Object.entries(files)) {
      const parts = p.split("/");
      let d = dir;
      for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part, { create: true });
      const w = await (await d.getFileHandle(parts[parts.length - 1]!, { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
  }, files);
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-home")).toBeVisible();
}

test("the library tags the animated templates, and a slide from one plays its steps", async ({ page }) => {
  await project(page);
  await page.goto("/#/templates");
  const cards = page.getByTestId("template-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "ED3-Metric gauge" }).getByTestId("template-animated")).toBeVisible();
  await expect(cards.filter({ hasText: "ED-Big statement" }).getByTestId("template-animated")).toHaveCount(0);

  await page.goto("/#/project");
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("gauge");
  await page.getByTestId("kind-template").check();
  await expect(page.getByTestId("template-pick")).toContainText("Animated");
  await page.getByRole("radio", { name: /ED3-Metric gauge/ }).check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/gauge$/);

  // the editor shows the diagram up to the selected step: tick 3 says 0.60 and FAIR, the leftovers say 0.80
  await page.getByRole("button", { name: /Edit group 3:/ }).click();
  await expect(page.locator("[data-dp-props] text", { hasText: /^0\.60$/ })).toHaveCount(1);
  await expect(page.locator("[data-dp-props] text", { hasText: /^FAIR$/ })).toHaveCount(2); // the readout's zone and the band's own label
  await expect(page.locator("[data-dp-props] text", { hasText: /^STEP 03 \/ 05$/ })).toHaveCount(1);
  await page.getByRole("button", { name: /Edit group 5:/ }).click();
  await expect(page.locator("[data-dp-props] text", { hasText: /^0\.80$/ })).toHaveCount(1);
  await expect(page.locator("[data-dp-props] text", { hasText: /^STEP 05 \/ 05$/ })).toHaveCount(1);

});
