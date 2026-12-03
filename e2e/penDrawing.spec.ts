import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");

async function seed(page: Page) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "pen.mmd", sample("pen-demo.mmd"));
  await writeOnDisk(page, "pen.json", sample("pen-demo.json"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}
const next = (page: Page) => page.getByRole("button", { name: /^Next/ }).click();
const back = (page: Page) => page.getByRole("button", { name: /Prev/ }).click();
const view = (page: Page) => page.getByTestId("partial-view");
const opacity = (page: Page, id: string) => page.evaluate((id) => { const g = document.querySelector(`.static-diagram [data-prop-id="${id}"]`); return g ? Number(getComputedStyle(g).opacity) : null; }, id);
/** The pen cursor exists inside a drawing's group only while it is being drawn. */
const penCount = (page: Page, id: string) => page.evaluate((id) => document.querySelectorAll(`.static-diagram [data-prop-id="${id}"] [data-dp-pen]`).length, id);
const strokes = (page: Page, id: string) => page.evaluate((id) => document.querySelectorAll(`.static-diagram [data-prop-id="${id}"] path[stroke-linecap]`).length, id);

test("a drawing is drawn by a pen when its step arrives, and the pen leaves when it is done", async ({ page }) => {
  await seed(page);
  await page.goto("/#/control/pen");
  await expect(view(page).locator("svg")).toBeVisible();
  expect(await opacity(page, "underline")).toBe(0);
  expect(await strokes(page, "underline")).toBe(1);
  await next(page);
  await expect.poll(() => penCount(page, "underline")).toBe(1); // the pen is on its way
  await expect.poll(() => opacity(page, "underline")).toBe(1);
  await expect.poll(() => penCount(page, "underline"), { timeout: 6000 }).toBe(0); // done: the pen is gone, the line stays
  expect(await opacity(page, "underline")).toBe(1);
});

test("a drawing that waits for a click is drawn on its button, and an effect can switch the pen off", async ({ page }) => {
  await seed(page);
  await page.goto("/#/control/pen");
  await expect(view(page).locator("svg")).toBeVisible();
  await next(page);
  await next(page);
  expect(await opacity(page, "circle")).toBe(0);
  await expect(page.getByTestId("fx-fire")).toContainText("pen draw");
  await page.getByTestId("fx-fire").click();
  await expect.poll(() => penCount(page, "circle")).toBe(1);
  await expect.poll(() => penCount(page, "circle"), { timeout: 6000 }).toBe(0);
  expect(await opacity(page, "circle")).toBe(1);
  await next(page); // the third drawing has its pen switched off
  await expect.poll(() => opacity(page, "arrow")).toBe(1);
  expect(await penCount(page, "arrow")).toBe(0);
  expect(await strokes(page, "arrow")).toBe(3);
});

test("going back and jumping show the finished drawings at once, and the arrow outside the diagram is on the canvas", async ({ page }) => {
  await seed(page);
  await page.goto("/#/control/pen");
  await expect(view(page).locator("svg")).toBeVisible();
  await next(page);
  await next(page);
  await page.getByTestId("fx-fire").click();
  await next(page);
  await expect.poll(() => opacity(page, "arrow")).toBe(1);
  await back(page);
  expect(await opacity(page, "arrow")).toBe(0);
  expect(await opacity(page, "circle")).toBe(1); // clicked earlier, remembered
  expect(await penCount(page, "circle")).toBe(0); // shown, not redrawn
  // the arrow starts outside the diagram's own box, and is inside the canvas
  const arrow = JSON.parse(sample("pen-demo.json")).props.find((p: any) => p.id === "arrow");
  const right = await page.evaluate(() => {
    const vb = (document.querySelector('[data-testid="partial-view"] svg') as SVGSVGElement).viewBox.baseVal;
    return vb.x + vb.width;
  });
  expect(arrow.x).toBeGreaterThan(207); // beyond the diagram's own box
  expect(right).toBeGreaterThanOrEqual(arrow.x + arrow.w);
});

test("the presentation window draws too, and a reloaded window shows the finished drawing", async ({ page }) => {
  await seed(page);
  await page.goto("/#/control/pen");
  await expect(view(page).locator("svg")).toBeVisible();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await next(page);
  await expect.poll(() => opacity(pres, "underline")).toBe(1);
  await expect.poll(() => penCount(pres, "underline"), { timeout: 6000 }).toBe(0);
  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect.poll(() => opacity(pres, "underline")).toBe(1);
  expect(await penCount(pres, "underline")).toBe(0);
});

test("the drawing-demo sample: every drawing kind and effect plays, back and forth", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "dd.mmd", sample("drawing-demo.mmd"));
  await writeOnDisk(page, "dd.json", sample("drawing-demo.json"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/control/dd");
  await expect(view(page).locator("svg")).toBeVisible();
  for (const id of ["star", "underline", "check", "smiley", "zigzag", "arrow"]) expect(await opacity(page, id), id).toBe(0);
  expect(await strokes(page, "underline")).toBe(2);
  expect(await strokes(page, "smiley")).toBe(4);
  await next(page); // the star, with a pen
  await expect.poll(() => penCount(page, "star")).toBe(1);
  await expect.poll(() => penCount(page, "star"), { timeout: 6000 }).toBe(0);
  await next(page); // the underline after the box, the check waits, the zigzag fades in
  await expect.poll(() => opacity(page, "underline")).toBe(1);
  await expect.poll(() => opacity(page, "zigzag")).toBe(1);
  expect(await opacity(page, "check")).toBe(0);
  await page.getByTestId("fx-fire").click();
  await expect.poll(() => opacity(page, "check")).toBe(1);
  await expect.poll(() => penCount(page, "underline"), { timeout: 8000 }).toBe(0);
  await next(page); // the smiley pops, with no pen
  await expect.poll(() => opacity(page, "smiley")).toBe(1);
  expect(await penCount(page, "smiley")).toBe(0);
  await next(page); // the star goes, the arrow is drawn a second late
  await expect.poll(() => opacity(page, "star")).toBe(0);
  // the arrow's subgroup starts a second late: the pen is parked and invisible, then it appears and draws
  const penShown = () => page.evaluate(() => Number(getComputedStyle(document.querySelector('.static-diagram [data-prop-id="arrow"] [data-dp-pen]')!).opacity));
  expect(await penShown()).toBe(0);
  await expect.poll(penShown, { timeout: 5000 }).toBe(1);
  await expect.poll(() => penCount(page, "arrow"), { timeout: 8000 }).toBe(0);
  await back(page); // the star is back at once, the arrow is gone
  expect(await opacity(page, "star")).toBe(1);
  expect(await opacity(page, "arrow")).toBe(0);
  expect(await penCount(page, "star")).toBe(0);
});
