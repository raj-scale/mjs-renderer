import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Phase 65: the Morph slide transition between two slides of a presentation.
async function seed(page: Page, secondTransition: object | null = { effect: "morph", seconds: 1.2 }) {
  await page.setViewportSize({ width: 1400, height: 900 });
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
  await page.getByRole("button", { name: "+ New section" }).first().click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-S\/01-P$/);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect x="0" y="0" width="1600" height="900" fill="#0b1020"/></svg>`;
  const meta = (props: object[], extra: object = {}) => ({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], groups: [{ id: "g1", name: "Later", footnote: "A line for the audience", notes: "", elements: [], props: ["later"] }], props: [...props, { id: "later", kind: "text", text: "later", x: 100, y: 800, fontSize: 30, color: "#ffffff" }], ...extra });
  await page.evaluate(async ({ svg, a, b }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    await put("a.svg", svg); await put("a.json", JSON.stringify(a));
    await put("b.svg", svg); await put("b.json", JSON.stringify(b));
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["a", "b"] }));
  }, {
    svg,
    a: meta([{ id: "box", kind: "shape", form: "rect", x: 100, y: 100, w: 200, h: 100, fill: "#cc3333" }, { id: "gone", kind: "text", text: "leaving", x: 900, y: 600, fontSize: 40, color: "#ffffff" }]),
    b: meta([{ id: "box", kind: "shape", form: "rect", x: 1000, y: 500, w: 400, h: 200, fill: "#3366cc" }, { id: "fresh", kind: "text", text: "arriving", x: 200, y: 600, fontSize: 40, color: "#ffffff" }], secondTransition ? { transition: secondTransition } : {}),
  });
}

async function toSecondSlide(page: Page) {
  await page.goto("/#/p/01-S/01-P/control/a");
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1600, height: 900 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  await expect(pres.locator("[data-prop-id=box]")).toHaveCount(1);
  return pres;
}
const boxLeft = (pres: Page) => pres.evaluate(() => Math.round(document.querySelector("[data-dp-props] > [data-prop-id=box]")!.getBoundingClientRect().left));

test("a slide that asks for a morph glides what both slides share, and fades the rest", async ({ page }) => {
  await seed(page);
  const pres = await toSecondSlide(page);
  const start = await boxLeft(pres);
  await page.getByRole("button", { name: /Next/ }).first().click(); // the slide's one step
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
  await pres.waitForTimeout(500);
  const mid = await boxLeft(pres);
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(0, { timeout: 5000 });
  const end = await boxLeft(pres);
  expect(end).toBeGreaterThan(start + 600); // the box now sits where slide b puts it
  expect(mid).toBeGreaterThan(start + 20); // partway along the way (it started at the old place and was not there at the end yet)
  expect(mid).toBeLessThan(end);
});

test("the presenter's switch turns the transition off, and so does going back", async ({ page }) => {
  await seed(page);
  const pres = await toSecondSlide(page);
  await page.getByTestId("slide-transitions").uncheck();
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await pres.waitForTimeout(300);
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(0);
  await expect(pres.locator("[data-prop-id=fresh]")).toHaveCount(1);
  await page.getByTestId("slide-transitions").check();
  // Previous from the first step of b goes to a at its end, with a cut
  await page.getByRole("button", { name: /Previous slide/ }).first().click();
  await pres.waitForTimeout(300);
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(0);
});

test("a slide that does not ask for a morph opens with a cut", async ({ page }) => {
  await seed(page, null);
  const pres = await toSecondSlide(page);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await pres.waitForTimeout(300);
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(0);
});

// Phase 66: the footnote line, switched on and off by the presenter.
test("the footnote of the current step shows at the bottom, and the presenter can switch it off", async ({ page }) => {
  await seed(page, null);
  const pres = await toSecondSlide(page);
  await expect(pres.getByTestId("footnote")).toHaveCount(0); // before the first step
  await page.getByRole("button", { name: /Next/ }).first().click();
  await expect(pres.getByTestId("footnote")).toHaveText("A line for the audience");
  await page.getByTestId("footnotes-toggle").uncheck();
  await expect(pres.getByTestId("footnote")).toHaveCount(0);
  await page.getByTestId("footnotes-toggle").check();
  await expect(pres.getByTestId("footnote")).toHaveCount(1);
});
