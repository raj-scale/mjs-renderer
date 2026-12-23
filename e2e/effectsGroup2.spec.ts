import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// Phase 60.5: encircle, stamp and mark in the presentation window, forward and back.
test("encircle, stamp and mark are drawn on a prop and taken away again", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [],
    groups: [
      { id: "1", name: "Marks", notes: "", elements: [], props: ["card", "word"], effects: [
        { id: "e", type: "encircle", target: "card", duration: 0.2 },
        { id: "s", type: "stamp", target: "card", form: "check", duration: 0.2 },
        { id: "m", type: "mark", target: "word", duration: 0.2 } ] },
      { id: "2", name: "Judge", notes: "", elements: [], effects: [
        { id: "s2", type: "stamp", target: "card", form: "cross", duration: 0.2 },
        { id: "m2", type: "mark", target: "word", form: "underline", duration: 0.2 },
        { id: "e2", type: "encircle", target: "card", to: 0, duration: 0.2 } ] },
    ],
    props: [
      { id: "card", kind: "shape", form: "rect", x: 300, y: 300, w: 300, h: 200, fill: "#3b4a7a" },
      { id: "word", kind: "text", text: "Key term", x: 800, y: 400, fontSize: 80, color: "#ffffff" },
    ],
  };
  await writeOnDisk(page, "slide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#0b1020"/></svg>`);
  await writeOnDisk(page, "slide.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /slide/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1600, height: 900 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const marks = (id: string) => pres.evaluate((i) => [...document.querySelectorAll(`[data-dp-props] [data-prop-id="${i}"] [data-mark]`)].map((e) => `${e.getAttribute("data-mark")}:${e.tagName}`), id);
  expect(await marks("card")).toEqual([]);
  const next = page.getByRole("button", { name: /Next/ }).first();
  await next.click();
  await pres.waitForTimeout(1000);
  expect(await marks("card")).toEqual(["encircle:ellipse", "stamp:g"]);
  expect(await marks("word")).toEqual(["mark:rect"]);
  await pres.screenshot({ path: "test-results/group2-step1.png" });
  await next.click();
  await pres.waitForTimeout(1000);
  expect(await marks("card")).toEqual(["stamp:g"]);
  expect(await marks("word")).toEqual(["mark:line"]);
  await pres.screenshot({ path: "test-results/group2-step2.png" });
  await page.getByRole("button", { name: /Previous/ }).first().click();
  await pres.waitForTimeout(800);
  expect(await marks("card")).toEqual(["encircle:ellipse", "stamp:g"]);
});
