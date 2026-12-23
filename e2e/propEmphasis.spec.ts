import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// Auto highlight and Arrow animation reach the props of a slide made from a template, not only diagram elements.
test("auto highlight marks the newest group's props and arrow animation animates its lines", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "instant", references: [],
    groups: [
      { id: "s0", name: "One", notes: "", elements: [], props: ["t0"] },
      { id: "s1", name: "Two", notes: "", elements: [], props: ["t1", "l1"] },
    ],
    props: [
      { id: "t0", kind: "text", text: "First", x: 100, y: 100, fontSize: 40, color: "#111111" },
      { id: "t1", kind: "text", text: "Second", x: 100, y: 300, fontSize: 40, color: "#111111" },
      { id: "l1", kind: "drawing", x: 100, y: 400, w: 300, h: 10, vw: 300, vh: 10, arrow: true, strokes: [{ color: "#4f46e5", width: 4, points: [[0, 5], [300, 5]] }], alt: "" },
    ],
  };
  await writeOnDisk(page, "s.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect width="1280" height="720" fill="#ffffff"/></svg>`);
  await writeOnDisk(page, "s.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /s\b/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await page.getByLabel("Auto highlight").check();
  await page.getByLabel("Arrow animation").check();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  const g = (id: string) => pres.locator(`[data-dp-props] [data-prop-id="${id}"]`);
  await expect(g("t1")).toHaveAttribute("data-highlight", "");
  await expect(g("l1")).toHaveAttribute("data-prop-flow", "dashed");
  await expect(g("t0")).not.toHaveAttribute("data-highlight", ""); // only the newest group
  await page.getByLabel("Auto highlight").uncheck();
  await expect(g("t1")).not.toHaveAttribute("data-highlight", "");

  // a click on a prop in the audience view opens the same menu: highlight it by hand, and animate a line
  const view = page.getByTestId("partial-view");
  const box = await view.locator(`[data-prop-id="t1"]`).boundingBox();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.getByRole("menuitem", { name: "Highlight", exact: true }).click();
  await expect(g("t1")).toHaveAttribute("data-highlight", "");
  const line = await view.locator(`[data-prop-id="l1"]`).boundingBox();
  await page.mouse.click(line!.x + line!.width / 2, line!.y + line!.height / 2);
  await page.getByRole("menuitem", { name: /Animate/ }).click();
  await page.getByRole("menuitem", { name: "Dashed" }).click();
  await page.getByLabel("Arrow animation").uncheck();
  await expect(g("l1")).toHaveAttribute("data-prop-flow", "dashed"); // by hand, so it stays when the switch is off
});

test("the presenter can make the presentation window's background transparent", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = { formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "instant", references: [], groups: [{ id: "s0", name: "One", notes: "", elements: [], props: ["t0"] }], props: [{ id: "t0", kind: "text", text: "Hi", x: 100, y: 100, fontSize: 40, color: "#111111" }] };
  await writeOnDisk(page, "b.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect x="0" y="0" width="1280" height="720" fill="#ffffff"/></svg>`);
  await writeOnDisk(page, "b.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /b\b/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const bg = () => pres.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector(".present")!).backgroundColor, getComputedStyle(document.querySelector(".present .static-diagram svg > rect")!).fill]);
  expect((await bg())[0]).toBe("rgb(255, 255, 255)");
  await page.getByLabel("Transparent background").check();
  await expect.poll(bg).toEqual(["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)", "none"]);
  await page.getByLabel("Transparent background").uncheck();
  await expect.poll(async () => (await bg())[0]).toBe("rgb(255, 255, 255)");
});
