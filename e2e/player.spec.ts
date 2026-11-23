import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation, shownKeys } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

const cumulative = (n: number) => SAMPLE_GROUPS.slice(0, n).flat().sort();

async function openControl(page: Page, name = "sample") {
  await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Present" }).click();
  await expect(page).toHaveURL(new RegExp(`#/control/${name}`));
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("full-view").locator("svg")).toBeAttached(); // the full diagram is hidden until opened
}

async function openPresentation(page: Page) {
  const [pres] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click(),
  ]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  return pres;
}

test("drives the presentation window through all 8 groups with buttons and keys", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, references: true });
  await openControl(page);
  await expect(page.getByTestId("window-status")).toHaveText("No presentation window");
  await expect(page.getByTestId("narration")).toContainText("Press Next");
  await expect(page.getByRole("button", { name: "◀ Previous" })).toBeDisabled();

  const pres = await openPresentation(page);
  await expect(page.getByTestId("window-status")).toHaveText("Presentation window open");

  // the audience screen is chrome-free and starts empty
  // apart from the temporary "Go fullscreen" hint, which only exists until the window is fullscreen (see fullscreen.spec.ts)
  expect(await pres.locator("button, input, textarea, select, a, header, nav").evaluateAll((els) => els.filter((e) => !e.closest('[data-testid="fullscreen-hint"]')).length)).toBe(0);
  expect(await shownKeys(pres)).toEqual([]);

  for (let n = 1; n <= 8; n++) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(page.getByTestId("step-label")).toHaveText(`Step ${n} of 8`);
    await expect.poll(() => shownKeys(pres)).toEqual(cumulative(n));
    await expect(page.getByTestId("partial-view").locator('[data-dp-key]').first()).toBeAttached();
    await expect(page.getByTestId("narration")).toContainText(`Step ${n}: Group ${n}`);
    await expect(page.getByTestId("narration")).toContainText(`Say this at step ${n}.`);
    const states = await page.getByTestId("steps").locator("li").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state));
    expect(states).toEqual(Array.from({ length: 8 }, (_, i) => (i + 1 < n ? "done" : i + 1 === n ? "active" : "upcoming")));
  }
  await expect(page.getByRole("button", { name: "Next ▶" })).toBeDisabled();

  // keyboard: left/right/space, clamped at both ends
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("step-label")).toHaveText("Step 7 of 8");
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(7));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("step-label")).toHaveText("Step 8 of 8");
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect.poll(() => shownKeys(pres)).toEqual([]);

  // references are links that open safely
  const link = page.getByRole("link", { name: "Runbook" });
  await expect(link).toHaveAttribute("href", "https://wiki.example.com/runbook");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

test("partial view on the control screen shows the same reveal as the audience screen", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS);
  await openControl(page);
  const partial = () => page.getByTestId("partial-view").evaluate((root) => {
    const keys = new Set<string>();
    root.querySelectorAll<SVGElement>("[data-dp-key]").forEach((el) => getComputedStyle(el).opacity === "1" && keys.add(el.dataset.dpKey!));
    return [...keys].sort();
  });
  const full = () => page.getByTestId("full-view").evaluate((root) => new Set([...root.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey)).size);
  expect(await full()).toBe(19);
  expect(await partial()).toEqual([]);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(partial).toEqual(cumulative(2));
  expect(await full()).toBe(19);
});

test("a reopened or reloaded presentation window resumes at the current step", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS);
  await openControl(page);
  let pres = await openPresentation(page);
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(4));

  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(4));

  await pres.close();
  await expect(page.getByTestId("window-status")).toHaveText("Presentation window closed");
  await page.getByRole("button", { name: "Next ▶" }).click(); // keep presenting without the window
  pres = await openPresentation(page);
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(5));
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(6));
});

test("the reveal style toggle controls animation on the presentation window", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { mode: "animated" });
  await openControl(page);
  const pres = await openPresentation(page);
  const transition = () => pres.evaluate(() => (document.querySelector('[data-dp-key="n:A"]') as SVGElement).style.transition);
  await expect(page.getByLabel("Reveal style")).toHaveValue("animated");
  expect(await transition()).toContain("opacity");
  await page.getByLabel("Reveal style").selectOption("instant");
  await expect.poll(transition).toBe("none");
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect.poll(() => shownKeys(pres)).toEqual(cumulative(1)); // immediate, no waiting for a transition
  await page.getByLabel("Reveal style").selectOption("animated");
  await expect.poll(transition).toContain("opacity");
});

test("playback is blocked until every element is grouped", async ({ page }) => {
  await seedPresentation(page, "partial", SAMPLE, SAMPLE_GROUPS.slice(0, 5));
  await page.getByRole("row", { name: /partial/ }).getByRole("button", { name: "Present" }).click();
  const blocked = page.getByTestId("blocked");
  await expect(blocked).toContainText("can't be played yet");
  await expect(blocked).toContainText("Not in any group");
  await expect(blocked).toContainText("G");
  await expect(page.getByRole("button", { name: "Next ▶" })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Open presentation window/ })).toBeDisabled();
  await expect(blocked.getByRole("link", { name: "Fix in the setup screen" })).toHaveAttribute("href", /setup\/partial/);
});

test("a presentation with missing elements names the impacted group", async ({ page }) => {
  await seedPresentation(page, "stale", "flowchart TD\n  A --> B", [["n:A", "n:B", "e:L_A_B_0", "n:GONE"]]);
  await page.getByRole("row", { name: /stale/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("blocked")).toContainText('Group "Group 1" has missing elements: GONE');
});
