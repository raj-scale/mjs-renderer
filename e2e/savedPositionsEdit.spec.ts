import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function open(page: Page, positions?: unknown) {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
  await writeOnDisk(page, "demo.mmd", sample("effects-demo.mmd"));
  const meta = JSON.parse(sample("effects-demo.json"));
  delete meta.props;
  meta.groups.forEach((g: any) => { delete g.effects; delete g.props; delete g.children; });
  if (positions) meta.positions = positions;
  await writeOnDisk(page, "demo.json", JSON.stringify(meta));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/demo");
  await expect(page.locator(".diagram svg")).toBeVisible();
}
const centre = async (page: Page, key: string) => {
  const b = (await page.locator(`.diagram [data-dp-key="${key}"]`).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test("nodes moved on the control screen and saved show where they were put in the edit screen, arrows following", async ({ page }) => {
  await open(page);
  const a0 = await centre(page, "n:A"), b0 = await centre(page, "n:B");
  const edgeKey = await page.locator('.diagram [data-dp-key^="e:"]').first().getAttribute("data-dp-key");
  const edge0 = await page.locator(`.diagram [data-dp-key="${edgeKey}"]`).first().evaluate((e) => e.querySelector("path")?.getAttribute("d") ?? e.getAttribute("d"));

  await open(page, { layout: "written", offsets: { "n:A": { dx: 120, dy: 0 } } });
  const a1 = await centre(page, "n:A"), b1 = await centre(page, "n:B");
  expect(a1.x - b1.x).toBeGreaterThan(a0.x - b0.x + 20); // moved right of where it was, compared with a node that stayed
  const edge1 = await page.locator(`.diagram [data-dp-key="${edgeKey}"]`).first().evaluate((e) => e.querySelector("path")?.getAttribute("d") ?? e.getAttribute("d"));
  expect(edge1).not.toBe(edge0);
  // grouping still works on the moved node
  await page.locator('.diagram [data-dp-key="n:A"]').first().click();
  await expect(page.getByRole("button", { name: /Create group from selection \(1\)/ })).toBeVisible();
});

test("positions saved for a flipped layout show the diagram in that layout", async ({ page }) => {
  await open(page, { layout: "horizontal", offsets: {} });
  const [a, b] = [await centre(page, "n:A"), await centre(page, "n:B")];
  expect(b.x).toBeGreaterThan(a.x + 20); // left to right
  expect(Math.abs(b.y - a.y)).toBeLessThan(30);
});

test("a node moved far outside the layout's own area is not cut off: the canvas grows to hold it", async ({ page }) => {
  await open(page, { layout: "written", offsets: { "n:A": { dx: -500, dy: 400 } } });
  const svg = (await page.locator(".diagram svg").first().boundingBox())!;
  const node = (await page.locator('.diagram [data-dp-key="n:A"]').first().boundingBox())!;
  expect(node.x).toBeGreaterThanOrEqual(svg.x - 1);
  expect(node.y + node.height).toBeLessThanOrEqual(svg.y + svg.height + 1);
  expect(node.x + node.width).toBeLessThanOrEqual(svg.x + svg.width + 1);
});
