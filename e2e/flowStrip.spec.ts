import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// The Flow strip on the control screen (Phase 43.2): the stages of a flow, the groups inside each, and jumping to any of them.
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", "flowchart LR\n  X --> Y", [["n:X"], ["n:Y", "e:L_X_Y_0"]], { notes: true, mode: "instant" });
  await seedPresentation(page, "Plain", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode: "instant" });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode: "instant" });
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  // host: a, b, then the page Other, then one more host group
  json.groups.push({ id: "pg", name: "Other page", notes: "", elements: [], page: { name: "Other", effect: "fade", duration: 0.2 } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
});

const items = (page: Page) => page.getByTestId("flow-item");
const here = (page: Page) => page.locator('[data-testid="flow-item"][aria-current="step"]');

test("lists each stage with the groups inside it, and the transition between them", async ({ page }) => {
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("flow-strip")).toBeVisible();
  await expect(page.getByTestId("flow-run")).toHaveCount(2);
  await expect(page.getByTestId("flow-run").nth(0)).toContainText("This presentation");
  await expect(page.getByTestId("flow-run").nth(1)).toContainText("Page: Other");
  // the page's inner groups are listed (the Sequence list does not show them)
  await expect(items(page)).toHaveCount(6); // Start, 2 host groups, Enter, 2 page groups
  await expect(page.getByTestId("flow-transition")).toHaveCount(1);
  await expect(page.getByTestId("flow-transition")).toContainText("fades");
});

test("marks where you are, and follows Next and Back", async ({ page }) => {
  await page.goto("/#/control/Host");
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await expect(here(page)).toHaveAttribute("data-pos", "0");
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(here(page)).toHaveAttribute("data-pos", "1");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /Next/ }).click();
  await expect(here(page)).toHaveAttribute("data-pos", "4");
  await expect(page.getByTestId("flow-run").nth(1)).toHaveAttribute("data-current", "true");
  await page.getByRole("button", { name: /Prev/ }).click();
  await expect(here(page)).toHaveAttribute("data-pos", "3"); // the page's entry step: still inside the page
  await expect(page.getByTestId("flow-run").nth(1)).toHaveAttribute("data-current", "true");
  await page.getByRole("button", { name: /Prev/ }).click();
  await expect(here(page)).toHaveAttribute("data-pos", "2"); // back on the host
  await expect(page.getByTestId("flow-run").nth(0)).toHaveAttribute("data-current", "true");
});

test("clicking an item jumps there, across a page boundary, and the step label follows", async ({ page }) => {
  await page.goto("/#/control/Host");
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await page.locator('[data-testid="flow-item"][data-pos="5"]').click(); // the last group of the page
  await expect(page.getByTestId("step-label")).toHaveText("Step 5 of 5");
  await expect(here(page)).toHaveAttribute("data-pos", "5");
  await page.locator('[data-testid="flow-item"][data-pos="1"]').click(); // back to a host group
  await expect(page.getByTestId("step-label")).toHaveText("Step 1 of 5");
  await page.locator('[data-testid="flow-item"][data-pos="3"]').click(); // the page's entry
  await expect(page.getByTestId("step-label")).toHaveText("Step 3 of 5");
});

test("a presentation without page groups has no strip", async ({ page }) => {
  await page.goto("/#/control/Plain");
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  await expect(page.getByTestId("flow-strip")).toHaveCount(0);
});
