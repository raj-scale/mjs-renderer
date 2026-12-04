import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

// At the start nothing is revealed, so no element may ever be on screen, not even for a moment while the diagram is being set up.
// In the animated reveal style the diagram used to appear at full opacity and fade out.
const watch = (p: Pick<Page, "addInitScript">) =>
  p.addInitScript(() => {
    const w = window as unknown as { __seen: number };
    w.__seen = 0;
    const tick = () => {
      const root = document.querySelector('[data-testid="presentation"], [data-testid="partial-view"]');
      root?.querySelectorAll<SVGElement>("[data-dp-key]").forEach((e) => { if (parseFloat(getComputedStyle(e).opacity) > 0.02) w.__seen++; });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const seen = (p: Page) => p.evaluate(() => (window as unknown as { __seen: number }).__seen);

test("nothing flashes when the presentation window opens, in the animated style", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "flash", SAMPLE, SAMPLE_GROUPS, { mode: "animated" });
  await watch(page.context()); // also runs in the window that is opened next
  await page.getByRole("row", { name: /flash/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.waitForTimeout(1200);
  expect(await seen(pres)).toBe(0);
});

test("nothing flashes in the audience view of the control screen", async ({ page }) => {
  await watch(page);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "flash2", SAMPLE, SAMPLE_GROUPS, { mode: "animated" });
  await page.goto("/#/control/flash2");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await page.waitForTimeout(1200);
  expect(await seen(page)).toBe(0);
});
