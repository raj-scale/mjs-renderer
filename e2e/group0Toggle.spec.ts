import { expect, test } from "@playwright/test";
import { freshLibrary, seedPresentation, shownKeys, writeOnDisk } from "./helpers";

// Group 0 can be switched off for now on the control screen, and the presentation window follows (Phase 40).
test("the Group 0 switch hides the always-visible elements and pinned props in both windows, and shows them again", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "g0t", "flowchart LR\n  A --> B --> C", [["n:B"], ["n:C", "e:L_B_C_0"]]);
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("g0t.json")).getFile()).text();
  }));
  json.base = ["n:A", "e:L_A_B_0"];
  json.props = [{ id: "logo", kind: "text", text: "LOGO", x: 0, y: 0, fontSize: 20, color: "#111827", pin: { corner: "tl", inset: 2, size: 3 } }];
  await writeOnDisk(page, "g0t.json", JSON.stringify(json));
  await page.goto("/#/control/g0t");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  const logo = (p: typeof page) => p.locator("[data-pinned-id='logo']");

  await expect(logo(page)).toBeVisible();
  await expect(logo(pres)).toBeVisible();
  await expect.poll(() => shownKeys(pres)).toContain("n:A");

  await page.getByTestId("group0-toggle").uncheck();
  await expect(logo(page)).toHaveCount(0);
  await expect(logo(pres)).toHaveCount(0);
  await expect.poll(() => shownKeys(pres)).not.toContain("n:A");
  // the control screen's audience view (not the full diagram, which is always fully shown for the pre-flight check)
  const audience = () => page.getByTestId("partial-view").evaluate((root) => [...root.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey));
  await expect.poll(audience).not.toContain("n:A");

  await page.getByRole("button", { name: "Next ▶" }).click(); // stepping keeps it off
  await expect(logo(pres)).toHaveCount(0);
  await expect.poll(() => shownKeys(pres)).toContain("n:B");

  await page.getByTestId("group0-toggle").check();
  await expect(logo(pres)).toBeVisible();
  await expect.poll(() => shownKeys(pres)).toContain("n:A");
});

test("there is no Group 0 switch when there is no Group 0", async ({ page }) => {
  await freshLibrary(page);
  await seedPresentation(page, "plain", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]]);
  await page.goto("/#/control/plain");
  await expect(page.getByTestId("step-label")).toBeVisible();
  await expect(page.getByTestId("group0-toggle")).toHaveCount(0);
});
