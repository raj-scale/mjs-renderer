import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// Phase 60.8 to 60.12: a cover that waits for a click, a swap, and a move along a curve.
test("cover clears on a click, swap crossfades, and a move can curve", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [],
    groups: [
      { id: "1", name: "Hidden", notes: "", elements: [], props: ["answer", "cover-1", "dot"], effects: [
        { id: "u", type: "move", target: "cover-1", dx: 360, trigger: "click", duration: 0.3 } ] },
      { id: "2", name: "Change", notes: "", elements: [], effects: [
        { id: "h", type: "hide", target: "before", duration: 0.2 },
        { id: "s", type: "show", target: "after", duration: 0.2 },
        { id: "a", type: "move", target: "dot", dx: 400, dy: 0, via: [[200, -200]], duration: 1.2, ease: "linear" } ] },
    ],
    props: [
      { id: "answer", kind: "text", text: "42", x: 300, y: 300, fontSize: 80, color: "#ffffff" },
      { id: "cover-1", kind: "shape", form: "rect", x: 280, y: 220, w: 300, h: 120, fill: "#1e293b" },
      { id: "dot", kind: "shape", form: "ellipse", x: 200, y: 700, w: 40, h: 40, fill: "#ffb547" },
      { id: "before", kind: "shape", form: "rect", x: 900, y: 300, w: 200, h: 100, fill: "#cc4444" },
      { id: "after", kind: "shape", form: "rect", x: 900, y: 300, w: 200, h: 100, fill: "#44cc66" },
    ],
  };
  await writeOnDisk(page, "slide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#0b1020"/></svg>`);
  await writeOnDisk(page, "slide.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /slide/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1600, height: 900 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const box = (id: string) => pres.evaluate((i) => { const g = document.querySelector(`[data-dp-props] [data-prop-id="${i}"]`) as SVGGElement | null; if (!g) return null; const r = g.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), op: g.style.opacity }; }, id);
  const next = page.getByRole("button", { name: /Next/ }).first();

  await next.click();
  await pres.waitForTimeout(800);
  const covered = await box("cover-1");
  expect(covered?.op).toBe("1"); // the panel waits over the answer until the click
  await page.getByTestId("fx-fire").click();
  await pres.waitForTimeout(800);
  const gone = await box("cover-1");
  expect(gone!.x).toBeGreaterThan(covered!.x + 300);

  const dot0 = await box("dot");
  await next.click();
  await pres.waitForTimeout(600); // halfway along the 1.2 s curve, which rises before it falls to the same height
  const mid = await box("dot");
  expect(mid!.y).toBeLessThan(dot0!.y - 60); // it left the straight line
  await pres.waitForTimeout(1200);
  const end = await box("dot");
  expect(end!.x - dot0!.x).toBeGreaterThan(300);
  expect(Math.abs(end!.y - dot0!.y)).toBeLessThan(3);
  expect((await box("before"))?.op).toBe("0");
  expect((await box("after"))?.op).toBe("1");
});
