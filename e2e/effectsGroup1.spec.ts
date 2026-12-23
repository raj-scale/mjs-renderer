import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// Phase 60.1: rotate, fill, strike, blur, spotlight and slide, in the presentation window, forward and back.
test("rotate, fill, strike, blur, spotlight and slide play and undo", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = {
    formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [],
    groups: [
      { id: "1", name: "Build", notes: "", elements: [], props: ["bar", "needle", "word", "card"], effects: [
        { id: "f", type: "fill", target: "bar", to: 0.5, duration: 0.3 },
        { id: "r", type: "rotate", target: "needle", to: 90, duration: 0.3 },
        { id: "b", type: "blur", target: "word", to: 10, duration: 0.2 },
        { id: "sp", type: "spotlight", target: "card", duration: 0.2 } ] },
      { id: "2", name: "Reveal", notes: "", elements: [], effects: [
        { id: "b2", type: "blur", target: "word", to: 0, duration: 0.2 },
        { id: "k", type: "strike", target: "word", duration: 0.2 },
        { id: "sp2", type: "spotlight", target: "card", to: 0, duration: 0.2 } ] },
    ],
    props: [
      { id: "bar", kind: "shape", form: "rect", x: 100, y: 100, w: 400, h: 40, fill: "#33cc88" },
      { id: "needle", kind: "shape", form: "rect", x: 700, y: 100, w: 200, h: 20, fill: "#ffffff" },
      { id: "word", kind: "text", text: "Answer", x: 100, y: 300, fontSize: 80, color: "#ffffff" },
      { id: "card", kind: "shape", form: "rect", x: 900, y: 500, w: 300, h: 200, fill: "#ff8800", reveal: { style: "slide", dir: "right" } },
    ],
  };
  await writeOnDisk(page, "slide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#0b1020"/></svg>`);
  await writeOnDisk(page, "slide.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /slide/ }).getByRole("button", { name: "Present" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1600, height: 900 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const style = (id: string) => pres.evaluate((i) => { const g = document.querySelector(`[data-dp-props] [data-prop-id="${i}"]`) as SVGGElement | null; return g ? { rotate: g.style.rotate, clip: g.style.clipPath, filter: g.style.filter, strike: !!g.querySelector("[data-strike]"), opacity: g.style.opacity } : null; }, id);
  const veil = () => pres.evaluate(() => document.querySelectorAll("[data-spotlight]").length);

  expect((await style("bar"))?.clip).toContain("inset");
  const next = page.getByRole("button", { name: /Next/ }).first();
  await next.click();
  await pres.waitForTimeout(1200);
  expect((await style("bar"))?.clip).toBe("inset(0px 50% 0px 0px)");
  expect((await style("needle"))?.rotate).toBe("90deg");
  expect((await style("word"))?.filter).toBe("blur(10px)");
  expect(await veil()).toBe(1);
  expect((await style("card"))?.opacity).toBe("1");
  await next.click();
  await pres.waitForTimeout(1200);
  expect((await style("word"))?.filter).toBe("");
  expect((await style("word"))?.strike).toBe(true);
  expect(await veil()).toBe(0);
  await page.getByRole("button", { name: /Previous/ }).first().click();
  await pres.waitForTimeout(800);
  expect((await style("word"))?.filter).toBe("blur(10px)");
  expect((await style("word"))?.strike).toBe(false);
  expect(await veil()).toBe(1);
});
