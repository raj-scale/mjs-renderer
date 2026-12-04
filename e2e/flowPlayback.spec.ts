import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

/** The elements the audience view shows (the full diagram behind the expand icon is always mounted, so it is left out). */
const shownKeys = (page: Page) =>
  page.getByTestId("partial-view").evaluate((root) => [...root.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey!).sort());

// Page groups play (Phase 41.4): a flow steps through the host, then a page, fading between them.
const OTHER_SRC = "flowchart LR\n  X --> Y";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", OTHER_SRC, [["n:X"], ["n:Y", "e:L_X_Y_0"]], { notes: true, mode: "instant" });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode: "instant" });
  // host: a, b, then the page Other
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  json.groups.push({ id: "pg", name: "Other page", notes: "Over to the other page.", elements: [], page: { name: "Other", effect: "fade", duration: 0.2 } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
const prev = (page: Page) => page.getByRole("button", { name: /Prev/ }).click();

test("Next walks the host, enters the page, steps its groups, and Back reverses it", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Next/ })).toBeEnabled();
  const labels: string[] = [];
  for (let i = 0; i < 5; i++) {
    await next(page);
    labels.push((await page.getByTestId("step-label").textContent())!);
  }
  expect(labels).toEqual(["Step 1 of 5", "Step 2 of 5", "Step 3 of 5", "Step 4 of 5", "Step 5 of 5"]);
  await expect(page.getByRole("button", { name: /Next/ })).toBeDisabled();
  // at the end the page is fully revealed
  await expect.poll(() => shownKeys(page)).toEqual(expect.arrayContaining(["n:X", "n:Y"]));
  for (let i = 0; i < 5; i++) await prev(page);
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

test("at the entry step the audience sees the page empty, and the narration is the page group's", async ({ page }) => {
  await next(page); await next(page); await next(page); // a, b, entry of Other
  await expect(page.getByTestId("step-label")).toHaveText("Step 3 of 5");
  await expect(page.getByRole("heading", { name: /Sequence \(3\)/ })).toBeVisible();
  await expect.poll(() => shownKeys(page)).toEqual([]);
  await expect(page.getByText("Over to the other page.")).toBeVisible();
  await next(page);
  await expect.poll(() => shownKeys(page)).toEqual(["n:X"]);
  await expect(page.getByText("Say this at step 1.")).toBeVisible(); // the page's own narration
  await prev(page); await prev(page); // back on the host at its last group
  await expect.poll(() => shownKeys(page)).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
});

test("the presentation window fades the page out and the next one in, and follows Back", async ({ page }) => {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  const stage = () => pres.locator(".canvas").getAttribute("data-stage");
  await expect.poll(stage).toBe("host");
  await next(page); await next(page);
  await next(page); // enter Other: fades out, swaps, fades in
  await expect.poll(stage, { timeout: 5000 }).toBe("page:pg");
  await expect(pres.locator(".canvas")).toHaveCSS("opacity", "1");
  await expect(pres.locator('.static-diagram svg [data-dp-key="n:X"]')).toBeAttached();
  await next(page);
  await expect(pres.locator('.static-diagram svg [data-dp-key="n:X"]')).toHaveCSS("opacity", "1");
  await prev(page); await prev(page); await prev(page);
  await expect.poll(stage, { timeout: 5000 }).toBe("host");
  await expect(pres.locator('.static-diagram svg [data-dp-key="n:A"]')).toBeAttached();
});

test("a window opened in the middle of a flow goes straight to the page, with no fade", async ({ page }) => {
  await next(page); await next(page); await next(page);
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  await expect(pres.locator(".canvas")).toHaveCSS("opacity", "1");
});
