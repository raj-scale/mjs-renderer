import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect(page.getByTestId("window-status")).toHaveText("Presentation window open");
  return pres;
}
const endButton = (page: Page) => page.getByRole("button", { name: "End presentation", exact: true });

test("End presentation asks first; keeping on leaves everything running", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await endButton(page).click();
  const dialog = page.getByRole("dialog", { name: "End the presentation?" });
  await expect(dialog).toContainText("closes the presentation window");
  await dialog.getByRole("button", { name: "Keep presenting" }).click();
  await expect(dialog).toHaveCount(0);
  expect(pres.isClosed()).toBe(false);
  await expect(page).toHaveURL(/#\/control\/sample/);
  await expect(page.getByTestId("step-label")).toHaveText("Step 1 of 8"); // nothing changed
});

test("Escape in the confirmation also keeps presenting", async ({ page }) => {
  const pres = await openWindow(page);
  await endButton(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(pres.isClosed()).toBe(false);
});

test("confirming closes the presentation window and returns to the library", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("button", { name: "Next ▶" }).click();
  const closed = pres.waitForEvent("close");
  await endButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await closed;
  expect(pres.isClosed()).toBe(true);
  await expect(page).toHaveURL(/#\/library/);
  await expect(page.getByRole("row", { name: /sample/ })).toBeVisible();
});

test("it also closes a presentation window this page lost track of, such as after the control screen was reloaded", async ({ page }) => {
  const pres = await openWindow(page);
  await page.reload();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("window-status")).toHaveText("No presentation window"); // this page no longer holds the window
  expect(pres.isClosed()).toBe(false);
  const closed = pres.waitForEvent("close");
  await endButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await closed;
  expect(pres.isClosed()).toBe(true);
  await expect(page).toHaveURL(/#\/library/);
});

test("with no presentation window open it simply returns to the library", async ({ page }) => {
  await endButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await expect(page).toHaveURL(/#\/library/);
});

test("a new presentation after ending starts fresh at step 0, with no drawings left over", async ({ page }) => {
  const pres = await openWindow(page);
  await page.getByRole("radio", { name: /^Pen/ }).click();
  const hide = pres.getByRole("button", { name: "Hide this hint" });
  if (await hide.count()) await hide.click(); // the hint is only there outside fullscreen, and the window now opens in fullscreen
  await pres.mouse.move(300, 300);
  await pres.mouse.down();
  await pres.mouse.move(500, 340, { steps: 6 });
  await pres.mouse.up();
  await expect(pres.getByTestId("drawing").locator("path")).toHaveCount(1);
  await page.getByRole("button", { name: "Next ▶" }).click();

  const closed = pres.waitForEvent("close");
  await endButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await closed;
  await expect(page).toHaveURL(/#\/library/);

  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const again = await openWindow(page);
  await expect(again.getByTestId("drawing").locator("path")).toHaveCount(0); // the drawing ended with the window
});
