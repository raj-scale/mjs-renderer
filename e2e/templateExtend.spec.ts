import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Extensible templates (Phase 51): the library says which templates can grow, and the slide editor adds a stage as a step of its own.
async function project(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  const roadmap = fs.readFileSync("samples/project/templates/EDv1/ED-roadmap/template.yaml", "utf8");
  const plain = fs.readFileSync("samples/project/templates/EDv1/ED-big-statement/template.yaml", "utf8");
  await page.evaluate(async ([roadmap, plain]) => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
    const lib = await root.getDirectoryHandle("e2e-library", { create: true });
    const tpl = await lib.getDirectoryHandle("templates", { create: true });
    for (const [n, text] of [["ED-roadmap", roadmap], ["ED-big-statement", plain]] as const) {
      // the roadmap sits in a group folder, as the shipped ED- templates do
      const dir = await (n === "ED-roadmap" ? await tpl.getDirectoryHandle("EDv1", { create: true }) : tpl).getDirectoryHandle(n, { create: true });
      const w = await (await dir.getFileHandle("template.yaml", { create: true })).createWritable();
      await w.write(text);
      await w.close();
    }
  }, [roadmap, plain]);
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-home")).toBeVisible();
}

test("the library marks the templates that can grow, and a slide adds a stage as a step", async ({ page }) => {
  await project(page);
  await page.goto("/#/templates");
  const cards = page.getByTestId("template-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "ED-Roadmap" }).getByTestId("template-group")).toHaveText("EDv1");
  await expect(cards.filter({ hasText: "ED-Roadmap" }).getByTestId("template-extensible")).toBeVisible();
  await expect(cards.filter({ hasText: "ED-Roadmap" }).getByTestId("template-adds")).toContainText("stage (up to 2 more)");
  await expect(cards.filter({ hasText: "ED-Big statement" }).getByTestId("template-extensible")).toHaveCount(0);

  // a slide from the roadmap
  await page.goto("/#/project");
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("map");
  await page.getByTestId("kind-template").check();
  await expect(page.getByTestId("template-pick")).toContainText("Extensible");
  await page.getByRole("radio", { name: "ED-Roadmap (you are here)" }).check();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/map$/);

  const stepNames = () => page.locator('[data-testid^="group-"] .gname').evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
  await expect.poll(async () => (await stepNames()).length).toBeGreaterThan(0);
  const before = (await stepNames()).length;
  const add = page.getByTestId("extend-stage");
  await expect(add).toBeEnabled();
  await add.click();
  await expect.poll(async () => (await stepNames()).length).toBe(before + 1);
  expect(await stepNames()).toContain("Stage 7");
  await add.click();
  await expect.poll(async () => (await stepNames()).includes("Stage 8")).toBe(true);
  await expect(add).toBeDisabled(); // 8 is the most

  // saved with the slide
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  const meta = await page.evaluate(async () => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    for (const p of ["01-S", "01-P"]) dir = await dir.getDirectoryHandle(p);
    return JSON.parse(await (await (await dir.getFileHandle("map.json")).getFile()).text());
  });
  expect(meta.template).toEqual({ name: "EDv1/ED-roadmap", added: { stage: 2 } });
  expect(meta.props.some((p: { id: string }) => p.id === "stage-6-c2")).toBe(true);
});
