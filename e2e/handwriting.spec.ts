import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function open(page: Page) {
  await page.setViewportSize({ width: 1700, height: 1100 });
  await freshLibrary(page);
  await writeOnDisk(page, "demo.mmd", sample("effects-demo.mmd"));
  const meta = JSON.parse(sample("effects-demo.json"));
  delete meta.props;
  meta.groups.forEach((g: any) => { delete g.effects; delete g.props; delete g.children; });
  await writeOnDisk(page, "demo.json", JSON.stringify(meta));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/demo");
  await expect(page.locator(".diagram svg")).toBeVisible();
  await page.getByTestId("group-0").click();
  await page.getByRole("tab", { name: /^Props/ }).click();
}
const disk = async (page: Page) => JSON.parse((await diskFiles(page))["demo.json"]);

test("Add handwriting writes the typed text as strokes, edits rewrite it, and it is a drawing that the pen reveals", async ({ page }) => {
  await open(page);
  await page.getByTestId("add-handwriting").click();
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
  await expect(page.getByTestId("props-panel").getByRole("button", { name: /^Handwriting: Handwritten text/ })).toHaveCount(1);
  const paths = page.locator(".diagram [data-dp-props] [data-prop-id] path, .diagram [data-dp-props] [data-prop-id] polyline");
  const before = await paths.count();
  expect(before).toBeGreaterThan(5);

  await page.getByTestId("hand-text").fill("Hi");
  await expect(page.getByTestId("props-panel").getByRole("button", { name: /^Handwriting: Hi$/ })).toHaveCount(1);
  expect(await paths.count()).toBeLessThan(before);
  await page.getByTestId("hand-font").selectOption("print");
  await page.getByTestId("hand-size").fill("40");
  // no Add strokes for text: it is made from the text
  await expect(page.getByTestId("add-strokes")).toHaveCount(0);
  // how it appears: the pen, like a drawing
  await expect(page.getByTestId("props-panel").getByText("Reveal style")).toBeVisible();

  await save(page);
  const m = await disk(page);
  expect(m.props).toHaveLength(1);
  expect(m.props[0]).toMatchObject({ kind: "drawing", hand: { text: "Hi", size: 40, font: "print" }, reveal: { style: "pen" } });
  expect(m.props[0].strokes.length).toBeGreaterThan(0);
  expect(m.groups[0].props).toEqual([m.props[0].id]);

  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((x) => `${x.id} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});

test("the ribbon's Insert > Handwriting adds one too", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Insert" }).click();
  await page.getByTestId("ribbon").getByRole("button", { name: "Handwriting" }).click();
  await expect(page.locator(".diagram [data-dp-props] [data-prop-id]")).toHaveCount(1);
  await expect(page.getByTestId("hand-text")).toHaveValue("Handwritten text");
});
