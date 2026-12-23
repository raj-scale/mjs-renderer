import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

test("count, scale and camera play in the presentation window (Phase 58.3)", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [],
    groups: [
      { id: "1", name: "Count", notes: "", elements: [], props: ["n", "box"], effects: [
        { id: "c", type: "count", target: "n", from: 0, to: 1500, text: "${n}K", duration: 1 },
        { id: "s", type: "scale", target: "box", scale: 2, duration: 0.5 } ] },
      { id: "2", name: "Zoom", notes: "", elements: [], effects: [{ id: "z", type: "camera", target: "box", scale: 2.5, duration: 0.6 }] },
      { id: "3", name: "Wide", notes: "", elements: [], effects: [{ id: "w", type: "camera", target: "box", scale: 1, duration: 0.6 }] },
    ],
    props: [
      { id: "n", kind: "text", text: "0", x: 200, y: 100, fontSize: 80, color: "#ffffff" },
      { id: "box", kind: "shape", form: "rect", x: 1100, y: 600, w: 100, h: 60, fill: "#ff8800" },
    ],
  };
  await writeOnDisk(page, "slide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#0b1020"/></svg>`);
  await writeOnDisk(page, "slide.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /slide/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1600, height: 900 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const txt = () => pres.evaluate(() => document.querySelector('[data-dp-props] [data-prop-id="n"] text')?.textContent);
  const box = () => pres.evaluate(() => { const r = document.querySelector('[data-dp-props] [data-prop-id="box"]')!.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), Math.round(r.width)]; });
  await page.getByRole("button", { name: /Next/ }).first().click();
  await pres.waitForTimeout(300);
  const mid = await txt();
  await pres.waitForTimeout(1500);
  expect(await txt()).toBe("$1,500K");
  const w1 = (await box())[2];
  await page.getByRole("button", { name: /Next/ }).first().click();
  await pres.waitForTimeout(1500);
  const b2 = await box();
  expect(Math.abs(b2[0] - 800)).toBeLessThan(40);
  expect(Math.abs(b2[1] - 450)).toBeLessThan(40);
  expect(b2[2]).toBeGreaterThan(w1 * 2);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await pres.waitForTimeout(1500);
  const b3 = await box();
  expect(Math.abs(b3[2] - w1)).toBeLessThan(3);
});
