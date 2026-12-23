import { expect, test } from "@playwright/test";
import { freshLibrary, writeOnDisk } from "./helpers";

// A slide whose steps reveal only props (as one made from a template does) must still be followed by the presentation window.
test("the presentation window centres the newest group of a props-only slide", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const prop = (id: string, y: number) => ({ id, kind: "text", text: id, x: 300, y, fontSize: 40, color: "#111111" });
  const meta = {
    formatVersion: 1,
    diagramType: "svg",
    source: "svg",
    defaultRevealMode: "instant",
    groups: [0, 1, 2].map((i) => ({ id: `s${i}`, name: `Step ${i + 1}`, notes: "", elements: [], props: [`p${i}`] })),
    props: [prop("p0", 100), prop("p1", 1300), prop("p2", 2500)],
    references: [],
  };
  await writeOnDisk(page, "tall.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 3000" width="800" height="3000"><rect width="800" height="3000" fill="none"/></svg>`);
  await writeOnDisk(page, "tall.json", JSON.stringify(meta));
  await page.reload();
  await page.getByRole("row", { name: /tall/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 700, height: 500 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await page.getByRole("button", { name: "Next ▶" }).click(); // step 1 shows p0, already in view
  for (const id of ["p1", "p2"]) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect.poll(async () =>
      pres.evaluate((id) => {
        const r = document.querySelector(`[data-dp-props] [data-prop-id="${id}"]`)!.getBoundingClientRect();
        return Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2) < 30;
      }, id),
    ).toBe(true);
  }
});
