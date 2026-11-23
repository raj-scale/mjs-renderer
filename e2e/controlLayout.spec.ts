import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
});

async function control(page: Page, opts: { notes?: boolean } = { notes: true }) {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: opts.notes, mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
}

const expand = (page: Page) => page.getByRole("button", { name: "Show full diagram" });
const overlay = (page: Page) => page.getByRole("dialog", { name: "Full diagram" });

test.describe("full diagram", () => {
  test("is hidden by default; the audience view has the room", async ({ page }) => {
    await control(page);
    await expect(page.getByTestId("full-view")).toBeHidden();
    await expect(overlay(page)).toBeHidden();
    await expect(expand(page)).toBeVisible();
    const partial = (await page.getByTestId("partial-view").boundingBox())!;
    expect(partial.width).toBeGreaterThan(900); // the freed space goes to the audience view
  });

  test("the icon blows it up into an overlay showing the whole diagram", async ({ page }) => {
    await control(page);
    await expand(page).click();
    await expect(overlay(page)).toBeVisible();
    await expect(overlay(page)).toHaveAttribute("aria-modal", "true");
    await expect(page.getByTestId("full-view").locator("svg")).toBeVisible();
    const shown = await page.getByTestId("full-view").evaluate((root) =>
      new Set([...root.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey)).size);
    expect(shown).toBe(19); // every element, whatever the current step
    const box = (await overlay(page).boundingBox())!;
    expect(box.width).toBeGreaterThan(1300);
    expect(box.height).toBeGreaterThan(700);
  });

  test("the overlay fits the whole diagram on screen without scrolling, tall or wide", async ({ page }) => {
    await control(page);
    const fits = () =>
      page.getByTestId("full-view").evaluate((frame) => {
        const f = frame.getBoundingClientRect();
        const svg = frame.querySelector("svg")!.getBoundingClientRect();
        // every drawn element lies inside the frame
        const inside = [...frame.querySelectorAll<SVGElement>("[data-dp-key]")].every((e) => {
          const r = e.getBoundingClientRect();
          return r.left >= f.left - 1 && r.right <= f.right + 1 && r.top >= f.top - 1 && r.bottom <= f.bottom + 1;
        });
        return { inside, tall: svg.height > svg.width, frameHeight: f.height, svgHeight: svg.height };
      });
    await expand(page).click();
    const vertical = await fits();
    expect(vertical.inside, JSON.stringify(vertical)).toBe(true); // the sample is tall; it must not be cut off
    await page.getByRole("button", { name: "Close full diagram" }).click();
    await page.getByLabel("Layout").selectOption("horizontal");
    await expand(page).click();
    await expect.poll(async () => (await fits()).inside).toBe(true);
    await page.getByRole("button", { name: "Close full diagram" }).click();
  });

  test("it shows the current layout, and the layout menu still works while it is hidden", async ({ page }) => {
    await control(page);
    await page.getByLabel("Layout").selectOption("horizontal");
    await expand(page).click();
    const wide = await page.getByTestId("full-view").locator("svg").first().evaluate((s) => { const vb = (s as unknown as SVGSVGElement).viewBox.baseVal; return vb.width > vb.height; });
    expect(wide).toBe(true);
  });

  test("closes with the close button, Escape, or a click outside, and focus returns to the icon", async ({ page }) => {
    await control(page);
    for (const how of ["button", "escape", "outside"] as const) {
      await expand(page).click();
      await expect(overlay(page)).toBeVisible();
      await expect(overlay(page)).toBeFocused();
      if (how === "button") await page.getByRole("button", { name: "Close full diagram" }).click();
      else if (how === "escape") await page.keyboard.press("Escape");
      else await page.mouse.click(5, 5);
      await expect(overlay(page)).toBeHidden();
      await expect(expand(page)).toBeFocused();
    }
  });

  test("keyboard focus stays inside while it is open", async ({ page }) => {
    await control(page);
    await expand(page).focus();
    await page.keyboard.press("Enter");
    await expect(overlay(page)).toBeVisible();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      expect(await overlay(page).evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
  });

  test("hiding it does not block playback: the pre-flight check still sees every element", async ({ page }) => {
    await control(page);
    await expect(page.getByTestId("blocked")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Next ▶" })).toBeEnabled();
    await expect(page.getByRole("button", { name: /Open presentation window/ })).toBeEnabled();
  });

  test("a presentation with an ungrouped element is still blocked with the full diagram hidden", async ({ page }) => {
    await seedPresentation(page, "partial", SAMPLE, SAMPLE_GROUPS.slice(0, 5));
    await page.getByRole("row", { name: /partial/ }).getByRole("button", { name: "Present" }).click();
    await expect(page.getByTestId("blocked")).toContainText("Not in any group");
    await expect(page.getByTestId("full-view")).toBeHidden();
  });

  test("axe finds nothing with the overlay open or closed", async ({ page }) => {
    await control(page);
    const scan = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`);
    expect(await scan()).toEqual([]);
    await expand(page).click();
    await expect(overlay(page)).toBeVisible();
    expect(await scan()).toEqual([]);
  });
});

test.describe("narration", () => {
  const narration = (page: Page) => page.getByTestId("narration");

  test("shows the moment each group appears, on every step, going forward and back", async ({ page }) => {
    await control(page);
    await expect(narration(page)).toContainText("Not started");
    await expect(narration(page)).toContainText("Press Next");
    for (let n = 1; n <= 8; n++) {
      await page.getByRole("button", { name: "Next ▶" }).click();
      await expect(narration(page)).toHaveAttribute("data-step", String(n));
      await expect(narration(page)).toContainText(`Step ${n}: Group ${n}`);
      await expect(narration(page)).toContainText(`Say this at step ${n}.`);
      await expect(narration(page)).toBeInViewport(); // visible without scrolling
    }
    for (let n = 7; n >= 1; n--) {
      await page.keyboard.press("ArrowLeft");
      await expect(narration(page)).toContainText(`Say this at step ${n}.`);
      await expect(narration(page)).not.toContainText(`Say this at step ${n + 1}.`);
    }
  });

  test("fades in each time a group appears", async ({ page }) => {
    await control(page);
    await page.getByRole("button", { name: "Next ▶" }).click();
    const body = narration(page).locator(".narration-body");
    expect(await body.evaluate((e) => getComputedStyle(e).animationName)).toBe("narration-in");
    // a new step swaps in a fresh element, which restarts the animation
    await body.evaluate((e) => ((e as HTMLElement & { __marker?: boolean }).__marker = true));
    await page.getByRole("button", { name: "Next ▶" }).click();
    expect(await narration(page).locator(".narration-body").evaluate((e) => (e as HTMLElement & { __marker?: boolean }).__marker ?? false)).toBe(false);
  });

  test("is large and prominent, and announced to screen readers", async ({ page }) => {
    await control(page);
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(narration(page)).toHaveAttribute("aria-live", "polite");
    expect(await narration(page).locator(".notes-text").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(20);
  });

  test("says so when a group has no narration", async ({ page }) => {
    await control(page, { notes: false });
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(narration(page)).toContainText("Step 1: Group 1");
    await expect(narration(page)).toContainText("No narration for this step.");
  });

  test("stepping with the keyboard after closing the overlay updates the narration", async ({ page }) => {
    await control(page);
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expand(page).click();
    await page.getByRole("button", { name: "Close full diagram" }).click();
    await page.keyboard.press("ArrowRight");
    await expect(narration(page)).toContainText("Say this at step 2.");
  });
});
