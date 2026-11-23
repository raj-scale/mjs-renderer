import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, makeGroup, newPresentation } from "./helpers";

const dash = (page: Page, sel: string) => page.evaluate((s) => {
  const el = document.querySelector(`.diagram ${s}`)!;
  const cs = getComputedStyle(el);
  return { dash: cs.strokeDasharray, op: getComputedStyle(el.closest("[data-dp-key]") ?? el).opacity };
}, sel);

test("elements in no group are dashed, grouped ones are solid", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "dash", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A"]);
  expect((await dash(page, 'g.node[data-dp-key="n:C"] rect')).dash).not.toBe("none");
  expect((await dash(page, 'g.node[data-dp-key="n:A"] rect')).dash).toBe("none");
});
