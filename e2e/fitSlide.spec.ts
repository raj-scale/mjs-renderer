import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// A slide made on a fixed canvas (as one from a template is) fills the presentation window instead of sitting at its own size.
test("a small canvas slide is fitted to the presentation window", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "instant", references: [],
    groups: [{ id: "s0", name: "One", notes: "", elements: [], props: ["p0"] }],
    props: [{ id: "p0", kind: "text", text: "Hello", x: 100, y: 100, fontSize: 40, color: "#111111" }],
  };
  await writeOnDisk(page, "slide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#ffffff"/></svg>`);
  await writeOnDisk(page, "slide.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /slide/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1920, height: 1080 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await expect.poll(() => pres.evaluate(() => Math.round(document.querySelector(".present .canvas .static-diagram svg")!.getBoundingClientRect().width))).toBe(1920);
  // a slide that fits the window is not followed: stepping leaves the view where it is
  const rectOf = () => pres.evaluate(() => { const r = document.querySelector(".present .canvas .static-diagram svg")!.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), scrollX, scrollY]; });
  const before = await rectOf();
  expect(before).toEqual([0, 0, 0, 0]); // flush with the window's top-left corner (no band), and not scrolled
  await page.getByRole("button", { name: /Next/ }).first().click();
  await pres.waitForTimeout(800);
  expect(await rectOf()).toEqual(before);
});
