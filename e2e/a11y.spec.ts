import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation, newPresentation, makeGroup } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

const scan = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
};

test("axe: library", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS);
  expect(await scan(page)).toEqual([]);
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Delete" }).click();
  expect(await scan(page)).toEqual([]);
});

test("axe: setup screen tabs", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, references: true });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.getByTestId("group-2").click(); // opens the group editor with its narration
  await expect(page.getByTestId("editor-panel")).toContainText("Say this at step 3.");
  expect(await scan(page)).toEqual([]);
  await page.getByRole("tab", { name: /References/ }).click();
  expect(await scan(page)).toEqual([]);
});

test("axe: control screen", async ({ page }) => {
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, references: true });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("full-view").locator("svg")).toBeAttached(); // the full diagram is hidden until opened
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.waitForTimeout(500); // the narration fades in for 350 ms; axe would judge the half-transparent text
  expect(await scan(page)).toEqual([]);
});

test("the setup diagram can be selected and grouped from the keyboard alone", async ({ page }) => {
  await newPresentation(page, "kbd", "flowchart LR\n  A --> B --> C");
  const el = (key: string) => page.locator(`.diagram [data-dp-key="${key}"]`).first();
  const create = page.getByRole("button", { name: /Create group from selection/ });

  await expect(el("n:A")).toHaveAttribute("role", "button");
  await expect(el("n:A")).toHaveAttribute("aria-label", "Node A");
  await expect(el("e:L_A_B_0")).toHaveAttribute("aria-label", "Edge A → B");

  await el("n:A").focus();
  await page.keyboard.press("Enter");
  await expect(create).toContainText("(1)");
  await expect(el("n:A")).toHaveAttribute("aria-pressed", "true");

  await el("n:B").focus();
  await page.keyboard.press("Space"); // adds
  await expect(create).toContainText("(2)");
  await el("n:A").focus();
  await page.keyboard.press("Space"); // removes
  await expect(create).toContainText("(1)");
  await expect(el("n:A")).toHaveAttribute("aria-pressed", "false");

  // keyboard focus is visible
  await el("n:C").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const outline = await el("n:C").evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(outline).not.toBe("none");

  await create.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Name of group 1")).toBeVisible();
  await expect(create).toContainText("(0)");
});
