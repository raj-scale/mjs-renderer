import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function open(page: Page, name: string, edit?: (m: any) => any) {
  await page.setViewportSize({ width: 1700, height: 1100 });
  await freshLibrary(page);
  await writeOnDisk(page, "r.mmd", sample(`${name}.mmd`));
  const meta = JSON.parse(sample(`${name}.json`));
  await writeOnDisk(page, "r.json", JSON.stringify(edit ? edit(meta) : meta));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/r");
  await expect(page.locator(".diagram svg")).toBeVisible();
}
const disk = async (page: Page) => JSON.parse((await diskFiles(page))["r.json"]);
const propTab = (page: Page) => page.getByRole("tab", { name: /^Props/ }).click();

test("an older file's pen effect shows as the prop's Reveal style, and changing it converts it: one way of appearing", async ({ page }) => {
  await open(page, "drawing-demo");
  await propTab(page);
  await page.getByTestId("prop-item-underline").click();
  await expect(page.getByTestId("reveal-style")).toHaveValue("pen");
  await expect(page.getByTestId("reveal-legacy")).toBeVisible();
  await expect(page.getByLabel("Reveal starts")).toHaveValue("after");
  await page.getByTestId("reveal-style").selectOption("fade");
  await expect(page.getByTestId("reveal-legacy")).toHaveCount(0);
  await save(page);
  const m = await disk(page);
  const prop = m.props.find((p: any) => p.id === "underline");
  expect(prop.reveal).toMatchObject({ style: "fade", timing: "after" });
  const g2 = m.groups.find((g: any) => g.id === "g2");
  expect(g2.effects.map((e: any) => e.target)).not.toContain("underline"); // the old effect entry is gone
  expect(g2.effects.map((e: any) => e.target)).toContain("check"); // the others are not touched
});

test("the form offers the styles of the prop's kind, keeps the settings, and Instant removes the reveal", async ({ page }) => {
  await open(page, "effects-demo", (m) => { m.groups.forEach((g: any) => { delete g.effects; }); m.groups[0].props = ["caption", "badge"]; return m; });
  await propTab(page);
  await page.getByTestId("prop-item-caption").click(); // a text
  await expect(page.getByTestId("reveal-style").locator("option")).toHaveText(["Appears with its group", "Fade in", "Pop up", "Slide in", "Type out"]);
  await page.getByTestId("prop-item-badge").click(); // an image
  await expect(page.getByTestId("reveal-style").locator("option")).toHaveText(["Appears with its group", "Fade in", "Pop up", "Slide in"]);
  await page.getByTestId("reveal-style").selectOption("pop");
  await page.getByLabel("Reveal delay in seconds").fill("1.5");
  await page.getByLabel("Reveal waits for a click").check();
  await page.getByLabel("Reveal starts").selectOption("after");
  await save(page);
  let m = await disk(page);
  expect(m.props.find((p: any) => p.id === "badge").reveal).toEqual({ style: "pop", timing: "after", delay: 1.5, trigger: "click" });
  await page.getByTestId("reveal-style").selectOption("instant");
  await save(page);
  m = await disk(page);
  expect(m.props.find((p: any) => p.id === "badge").reveal).toBeUndefined();
});

test("a prop in no group says its style is not used, and Preview shows the group's step and plays it", async ({ page }) => {
  await open(page, "effects-demo", (m) => { m.groups.forEach((g: any) => { delete g.effects; }); m.groups[1].props = ["badge"]; return m; });
  await propTab(page);
  await page.getByTestId("prop-item-note").click(); // owned by nothing
  await expect(page.getByTestId("reveal-style")).toBeDisabled();
  await expect(page.getByTestId("reveal-form")).toContainText("belongs to no group");
  await page.getByTestId("prop-item-badge").click();
  await expect(page.getByTestId("reveal-style")).toBeEnabled();
  await page.getByTestId("reveal-style").selectOption("pop");
  await page.getByTestId("reveal-preview").click();
  await page.getByRole("tab", { name: /^Groups/ }).click(); // the step bar is on the Groups tab
  await expect(page.getByTestId("preview-step")).toHaveText("Step 2 of 3");
});

test("a reveal style plays on the control screen and the presentation window, waits for a click, and moves with the prop", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await open(page, "effects-demo", (m) => {
    m.groups.forEach((g: any) => { delete g.effects; });
    m.props.find((p: any) => p.id === "badge").reveal = { style: "pop", trigger: "click", duration: 0.6 };
    m.groups[1].props = ["caption", "badge"];
    return m;
  });
  await page.goto("/#/control/r");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  const op = (id: string) => page.evaluate((id) => { const g = document.querySelector(`.static-diagram [data-prop-id="${id}"]`); return g ? Number(getComputedStyle(g).opacity) : null; }, id);
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click(); // group 2: the caption is there, the badge waits for its click
  await expect.poll(() => op("caption")).toBe(1);
  expect(await op("badge")).toBe(0);
  await expect(page.getByTestId("fx-fire")).toContainText("pop up");
  await page.getByTestId("fx-fire").click();
  await expect.poll(() => op("badge")).toBe(1);
  await page.getByRole("button", { name: /Prev/ }).click();
  await expect.poll(() => op("badge")).toBe(0); // gone with its group
});

test("pen-demo plays from the reveal styles on its drawings", async ({ page }) => {
  await open(page, "pen-demo");
  const m = await disk(page);
  expect(m.props.every((p: any) => p.reveal?.style === "pen")).toBe(true);
  expect(m.groups.every((g: any) => !g.effects)).toBe(true);
  await propTab(page);
  await page.getByTestId("prop-item-circle").click();
  await expect(page.getByLabel("Reveal waits for a click")).toBeChecked();
  await page.getByTestId("prop-item-arrow").click();
  await expect(page.getByLabel("Reveal shows a pen")).not.toBeChecked();
});
