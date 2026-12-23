import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const SHOTS = process.env.STYLE_SHOTS; // set to a folder to keep screenshots for a visual check
const src = (n: string) => readFileSync(`tests/fixtures/${n}.mmd`, "utf8");

async function render(page: import("@playwright/test").Page, name: string, theme: string) {
  await page.goto("/e2e/harness/style.html");
  await page.waitForFunction(() => (window as unknown as { harnessReady?: boolean }).harnessReady);
  await page.evaluate(([s, t]) => (window as unknown as { renderStyled(s: string, t: string): Promise<unknown> }).renderStyled(s, t), [src(name), theme]);
}

for (const theme of ["modern-dark-lime", "light-minimal", "brand-example", "polished-light"]) {
  test(`decision flow, ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1700, height: 1000 });
    await render(page, "fixture-decision", theme);
    // every keyed element survives, and nothing is hidden by the style
    expect(await page.locator("[data-dp-key]").count()).toBeGreaterThan(20);
    expect(await page.locator("[data-dp-key]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length)).toBe(0);
    // diamonds keep their geometry
    expect(await page.locator("g.node polygon").count()).toBeGreaterThanOrEqual(6);
    if (SHOTS) await page.locator("#out").screenshot({ path: `${SHOTS}/decision-${theme}.png` });
  });
}

test("funnel, dark", async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 700 });
  await render(page, "fixture-funnel", "modern-dark-lime");
  if (SHOTS) await page.locator("#out").screenshot({ path: `${SHOTS}/funnel-dark.png` });
});

test("a reject pill grows to hold its text and centres it", async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 1000 });
  await render(page, "fixture-decision", "modern-dark-lime");
  const pill = page.locator('[data-dp-key="n:D2"]'); // transferred_other_dept
  const r = await pill.locator(":scope > rect").evaluate((e) => ({ w: e.getBoundingClientRect().width, x: e.getBoundingClientRect().x }));
  const t = await pill.locator("p").first().evaluate((p) => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const b = range.getBoundingClientRect();
    return { w: b.width, x: b.x };
  });
  expect(t.w).toBeLessThanOrEqual(r.w - 40); // padding on both sides
  expect(Math.abs(t.x + t.w / 2 - (r.x + r.w / 2))).toBeLessThan(4); // centred
  if (SHOTS) await pill.screenshot({ path: `${SHOTS}/pill.png` });
});
