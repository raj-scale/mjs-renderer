import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Phase 65: the Morph slide transition between two slides of a presentation.
async function seed(page: Page, secondTransition: object | null = { effect: "morph", seconds: 1.2 }, svgs?: { a: string; b: string; base: string[] }, titles?: { a: object[]; b: object[] }) {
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
  await page.evaluate(async ({ svg, svgs, a, b }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    await put("a.svg", svgs ? svgs.a : svg); await put("a.json", JSON.stringify(a));
    await put("b.svg", svgs ? svgs.b : svg); await put("b.json", JSON.stringify(b));
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["a", "b"] }));
  }, {
    svg,
    svgs,
    a: meta([...(titles?.a ?? []), { id: "box", kind: "shape", form: "rect", x: 100, y: 100, w: 200, h: 100, fill: "#cc3333" }, { id: "gone", kind: "text", text: "leaving", x: 900, y: 600, fontSize: 40, color: "#ffffff" }], svgs ? { base: svgs.base } : {}),
    b: meta([...(titles?.b ?? []), { id: "box", kind: "shape", form: "rect", x: 1000, y: 500, w: 400, h: 200, fill: "#3366cc" }, { id: "fresh", kind: "text", text: "arriving", x: 200, y: 600, fontSize: 40, color: "#ffffff" }], { ...(secondTransition ? { transition: secondTransition } : {}), ...(svgs ? { base: svgs.base } : {}) }),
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

// The glide must start exactly where the old slide was, even when the diagram element sits inside a transformed group and the viewBox does
// not start at 0 (a kit or custom slide): the first frame must not jump, and the old and new copies must travel together.
test("a diagram element inside a transformed group glides from exactly where it was", async ({ page }) => {
  const wrap = (inner: string, vb: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="1600" height="900"><rect x="-200" y="-100" width="2000" height="1100" fill="#0b1020"/>${inner}</svg>`;
  await seed(page, { effect: "morph", seconds: 1.2 }, {
    a: wrap(`<g id="diagram" transform="translate(300 200) scale(0.8)"><g id="card"><rect x="0" y="0" width="300" height="120" fill="#cc3333"/><text x="20" y="60" fill="#fff">old</text></g><g id="other"><rect x="400" y="0" width="50" height="50" fill="#888"/></g></g>`, "-100 -50 1700 950"),
    b: wrap(`<g id="diagram" transform="translate(900 450) scale(1.2)"><g id="card"><rect x="0" y="0" width="200" height="80" fill="#3366cc"/><text x="20" y="40" fill="#fff">old</text></g><g id="other"><rect x="400" y="0" width="50" height="50" fill="#888"/></g></g>`, "-100 -50 1700 950"),
    base: ["g:card", "g:other"],
  });
  const pres = await toSecondSlide(page);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
  await pres.waitForFunction(() => document.getAnimations().some((x) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime)) && Number(x.effect?.getComputedTiming().endTime) > 500), null, { timeout: 5000 });
  const gap = await pres.evaluate(() => {
    const fin = (x: Animation) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime));
    document.getAnimations().filter(fin).forEach((x) => x.pause());
    const rect = (root: Element) => { const r = (root.querySelector("[data-dp-key*='card']") ?? (() => { throw new Error("no card in " + root.className + ": " + Array.from(root.querySelectorAll("[data-dp-key]")).map((e) => e.getAttribute("data-dp-key")).join(",")); })()).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
    const live = document.querySelector("[data-testid=presentation]")!, old = document.querySelector("[data-testid=morph-overlay]")!;
    const out: number[] = [];
    for (const f of [0, 0.4, 0.8, 1]) {
      document.getAnimations().filter(fin).forEach((x) => { x.currentTime = f * 1199; });
      const a = rect(live), b = rect(old);
      out.push(Math.max(...a.map((v, i) => Math.abs(v - b[i]!))));
    }
    return out;
  });
  for (const g of gap) expect(g).toBeLessThan(2); // the old and the new copy are in the same place all the way
});

// A slide's title does not glide: the old one pops out and the new one pops in, fast, while other shared things still glide.
test("the title pops out and in instead of gliding", async ({ page }) => {
  const title = (text: string, x: number, y: number) => ({ id: "title", kind: "text", text, x, y, fontSize: 60, color: "#ffffff" });
  await seed(page, { effect: "morph", seconds: 1.2 }, undefined, { a: [title("Old title", 100, 400)], b: [title("New title", 800, 700)] });
  const pres = await toSecondSlide(page);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
  const left = () => pres.evaluate(() => Math.round(document.querySelector("[data-dp-props] > [data-prop-id=title]")?.getBoundingClientRect().left ?? -1));
  await pres.waitForTimeout(250);
  const mid = await left();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(0, { timeout: 5000 });
  const end = await left();
  expect(Math.abs(mid - end)).toBeLessThan(3); // it never travelled: it is at its final place from the start
});

for (const [label, pa, pb] of [["same kind", false, false], ["pinned to plain", true, false], ["plain to pinned", false, true], ["both pinned", true, true]] as const) {
  test(`the old and new title never show together (${label})`, async ({ page }) => {
    const title = (text: string, x: number, y: number, pin: boolean) => ({ id: "title", kind: "text", text, x, y, fontSize: 60, color: "#ffffff", ...(pin ? { pin: { corner: "tl", inset: 3.9, size: 3.75 } } : {}) });
    await seed(page, { effect: "morph", seconds: 1.2 }, undefined, { a: [title("Old title", 100, 400, pa)], b: [title("New title", 100, 400, pb)] });
    const pres = await toSecondSlide(page);
    await page.getByRole("button", { name: /Next/ }).first().click();
    await page.getByRole("button", { name: /Next slide/ }).first().click();
    await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
    await pres.waitForFunction(() => document.getAnimations().some((x) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime)) && Number(x.effect?.getComputedTiming().endTime) > 100), null, { timeout: 5000 });
    const worst = await pres.evaluate(() => {
      const fin = (x: Animation) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime));
      document.getAnimations().filter(fin).forEach((x) => x.pause());
      const seen = (el: Element | null) => { let o = 1; while (el && el !== document.body) { o *= parseFloat(getComputedStyle(el).opacity); el = el.parentElement; } return o; };
      const find = (root: Element, text: string) => Array.from(root.querySelectorAll("text, div")).filter((e) => e.children.length === 0 && (e.textContent ?? "").trim() === text);
      const live = document.querySelector("[data-testid=presentation]")!, old = document.querySelector("[data-testid=morph-overlay]")!;
      let w = 0;
      for (let f = 0; f <= 1.0001; f += 0.02) {
        document.getAnimations().filter(fin).forEach((x) => { x.currentTime = Math.min(f, 1) * 1199; });
        const o = Math.max(0, ...find(old, "Old title").map(seen)), n = Math.max(0, ...find(live, "New title").map(seen));
        w = Math.max(w, Math.min(o, n));
      }
      return w;
    });
    expect(worst).toBeLessThan(0.1);
  });
}
// Two slides whose same-place thing says different words (a title): the old words must be gone before the new ones show, never both at once.
test("other words in the same place do not show over the old ones during the morph", async ({ page }) => {
  const wrap = (word: string, x: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect x="0" y="0" width="1600" height="900" fill="#0b1020"/><g id="diagram" transform="translate(40 60)"><g id="card"><rect x="${x}" y="0" width="300" height="120" fill="#33557a"/><text x="${x + 20}" y="60" fill="#fff" font-size="40">${word}</text></g><g id="other"><rect x="900" y="0" width="50" height="50" fill="#775533"/></g></g></svg>`;
  await seed(page, { effect: "morph", seconds: 1.2 }, { a: wrap("first title", 0), b: wrap("second heading", 40), base: ["g:card", "g:other"] });
  const pres = await toSecondSlide(page);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
  await pres.waitForFunction(() => document.getAnimations().some((x) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime)) && Number(x.effect?.getComputedTiming().endTime) > 500), null, { timeout: 5000 });
  const worst = await pres.evaluate(() => {
    const fin = (x: Animation) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime));
    document.getAnimations().filter(fin).forEach((x) => x.pause());
    const seen = (root: Element) => { let el: Element | null = root.querySelector("[data-dp-key*='card']"); let o = 1; while (el && el !== document.body) { o *= parseFloat(getComputedStyle(el).opacity); el = el.parentElement; } return o; };
    const live = document.querySelector("[data-testid=presentation]")!, old = document.querySelector("[data-testid=morph-overlay]")!;
    let w = 0;
    for (let f = 0; f <= 1.0001; f += 0.05) {
      document.getAnimations().filter(fin).forEach((x) => { x.currentTime = Math.min(f, 1) * 1199; });
      w = Math.max(w, Math.min(seen(live), seen(old)));
    }
    return w;
  });
  expect(worst).toBeLessThan(0.1);
});

// A card's icon sits in a small group of its own that is moved and scaled. Every part must glide as one piece with the card: the icon
// must keep its place inside the card all the way, not float on its own and join at the end.
test("the parts of a card, including an icon in a group of its own, glide together", async ({ page }) => {
  const wrap = (card: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect x="0" y="0" width="1600" height="900" fill="#0b1020"/><g id="diagram" transform="translate(40 60) scale(0.8)">${card}<g id="other"><rect x="900" y="0" width="50" height="50" fill="#888"/></g></g></svg>`;
  const card = (x: number, y: number, w: number, h: number, fill: string) => `<g id="card"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/><g transform="translate(${x + 20} ${y + 20}) scale(0.5)"><path d="M0 0H40V40H0z" fill="#fff"/></g></g>`;
  await seed(page, { effect: "morph", seconds: 1.2 }, { a: wrap(card(60, 100, 300, 120, "#cc3333")), b: wrap(card(500, 400, 240, 100, "#3366cc")), base: ["g:card", "g:other"] });
  const pres = await toSecondSlide(page);
  await page.getByRole("button", { name: /Next/ }).first().click();
  await page.getByRole("button", { name: /Next slide/ }).first().click();
  await expect(pres.getByTestId("morph-overlay")).toHaveCount(1);
  await pres.waitForFunction(() => document.getAnimations().some((x) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime)) && Number(x.effect?.getComputedTiming().endTime) > 500), null, { timeout: 5000 });
  const drift = await pres.evaluate(() => {
    const fin = (x: Animation) => Number.isFinite(Number(x.effect?.getComputedTiming().endTime));
    document.getAnimations().filter(fin).forEach((x) => x.pause());
    const live = document.querySelector("[data-testid=presentation]")!;
    const out: number[] = [];
    for (const f of [0, 0.3, 0.6, 1]) {
      document.getAnimations().filter(fin).forEach((x) => { x.currentTime = f * 1199; });
      const box = live.querySelector("[data-dp-key='g:card'] , rect[data-dp-key='g:card']")!.getBoundingClientRect();
      const icon = live.querySelector("path[data-dp-key='g:card']")!.getBoundingClientRect();
      out.push((icon.left - box.left) / box.width, (icon.top - box.top) / box.height);
    }
    return out;
  });
  // the icon's place as a fraction of the card is the same at the start, in the middle and at the end
  for (let i = 2; i < drift.length; i++) expect(Math.abs(drift[i]! - drift[i % 2]!)).toBeLessThan(0.04);
});
