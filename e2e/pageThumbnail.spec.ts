import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// The transition out "shrink to a thumbnail" (Phase 42), set on the page being left (here the host): it shrinks into a corner when the
// next page comes in; the presenter can resize it and bring it up large, and it is gone when the flow returns to the host.
const OTHER_SRC = "flowchart LR\n  X --> Y";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", OTHER_SRC, [["n:X"], ["n:Y", "e:L_X_Y_0"]], { notes: true, mode: "instant" });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode: "instant" });
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  json.transitionOut = { effect: "thumbnail", corner: "tr", size: 0.25 }; // the host goes out as a thumbnail
  json.groups.push({ id: "pg", name: "Other page", notes: "Over to the other page.", elements: [], page: { name: "Other", effect: "fade", duration: 0.2 } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
const prev = (page: Page) => page.getByRole("button", { name: /Prev/ }).click();
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  return pres;
}

test("the previous page shrinks into the chosen corner, shows the page as it was left, and is gone on the host", async ({ page }) => {
  const pres = await openWindow(page);
  await expect(page.getByTestId("thumb-panel")).toHaveCount(0);
  await next(page); await next(page); // a, b
  await expect(pres.getByTestId("stage-thumb")).toHaveCount(0);
  await next(page); // enter Other: the host goes out as a thumbnail
  const thumb = pres.getByTestId("stage-thumb");
  await expect(thumb).toBeVisible();
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  await expect(thumb).toHaveAttribute("data-open", "false");
  await expect.poll(async () => (await thumb.boundingBox())?.width ?? 0).toBeGreaterThan(200); // 25% of 1000, once the shrink is over
  await expect.poll(async () => { const b = (await thumb.boundingBox())!; return Math.round(b.width); }).toBeLessThanOrEqual(260);
  const b = (await thumb.boundingBox())!;
  expect(b.x + b.width).toBeGreaterThan(1000 - 40); // top right
  expect(b.y).toBeLessThan(40);
  // it shows the host as it was left: both nodes and the arrow, and the page itself shows nothing yet
  for (const k of ["n:A", "n:B", "e:L_A_B_0"]) await expect(thumb.locator(`[data-dp-key="${k}"]`)).toHaveCSS("opacity", "1");
  await expect(pres.locator('.canvas [data-dp-key="n:X"]')).toHaveCSS("opacity", "0");
  // it stays while the page's own groups step in
  await next(page);
  await expect(pres.locator('.canvas [data-dp-key="n:X"]')).toHaveCSS("opacity", "1");
  await expect(thumb).toBeVisible();
  // Back to the host: no thumbnail
  await prev(page); await prev(page); await prev(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host", { timeout: 5000 });
  await expect(pres.getByTestId("stage-thumb")).toHaveCount(0);
});

test("the presenter resizes it and brings it up from the control screen, and clicking it does the same", async ({ page }) => {
  const pres = await openWindow(page);
  await next(page); await next(page); await next(page);
  const thumb = pres.getByTestId("stage-thumb");
  await expect(thumb).toBeVisible();
  const panel = page.getByTestId("thumb-panel");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("thumb-size-value")).toHaveText("25%");
  await expect(panel.getByTestId("stage-thumb-preview").locator('[data-dp-key="n:A"]')).toHaveCSS("opacity", "1");

  await page.getByTestId("thumb-size").fill("40");
  await expect(page.getByTestId("thumb-size-value")).toHaveText("40%");
  await expect.poll(async () => Math.round((await thumb.boundingBox())!.width)).toBeGreaterThanOrEqual(380);

  await page.getByTestId("thumb-open").click(); // bring it up
  await expect(thumb).toHaveAttribute("data-open", "true");
  const big = (await thumb.boundingBox())!;
  expect(big.width).toBeGreaterThan(700);
  await expect(page.getByTestId("thumb-open")).toHaveText("Put back as thumbnail");
  await thumb.click(); // click it in the presentation window: back to the corner
  await expect(thumb).toHaveAttribute("data-open", "false");
  await expect(page.getByTestId("thumb-open")).toHaveText("Bring it up");
  await thumb.click(); // and up again
  await expect(thumb).toHaveAttribute("data-open", "true");
  await next(page); // a new step keeps it, a new page starts with it down; here the same page, still open
  await prev(page); await prev(page); await prev(page);
  await expect(pres.getByTestId("stage-thumb")).toHaveCount(0);
  await next(page); await next(page); await next(page);
  await expect(pres.getByTestId("stage-thumb")).toHaveAttribute("data-open", "false"); // re-entering starts with the thumbnail down
});

test("the control screen's audience view is in sync with the presentation window: same zoom, and the thumbnail in the same corner", async ({ page }) => {
  const pres = await openWindow(page);
  await next(page); await next(page); await next(page); await next(page); // into the page, one group in
  await expect(pres.getByTestId("stage-thumb")).toBeVisible();
  const ratio = async (p: Page, frame: string) => p.evaluate((sel) => {
    const svg = document.querySelector<SVGSVGElement>(sel)!;
    const root = document.querySelector<HTMLElement>(sel === ".present .canvas .static-diagram svg" ? ".present" : "[data-testid=partial-view]")!;
    return svg.getBoundingClientRect().width / (sel === ".present .canvas .static-diagram svg" ? window.innerWidth : root.clientWidth);
  }, frame);
  // the diagram takes the same share of the width in both (the thumbnail's own diagram must not be what is measured)
  await pres.getByRole("button", { name: "Hide this hint" }).click().catch(() => undefined);
  await expect.poll(async () => {
    const a = await ratio(pres, ".present .canvas .static-diagram svg");
    const b = await ratio(page, "[data-testid=partial-view] .static-diagram svg");
    return Math.abs(a - b) / a;
  }, { timeout: 5000 }).toBeLessThan(0.03);
  // zoom the presentation window: the audience view follows
  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  await expect.poll(async () => {
    const a = await ratio(pres, ".present .canvas .static-diagram svg");
    const b = await ratio(page, "[data-testid=partial-view] .static-diagram svg");
    return Math.abs(a - b) / a;
  }, { timeout: 5000 }).toBeLessThan(0.03);
  // the thumbnail is in the audience view too, in the same corner and about the same share of the width
  const inView = page.locator(".frame-wrap").getByTestId("stage-thumb");
  await expect(inView).toBeVisible();
  const f = (await page.getByTestId("partial-view").boundingBox())!;
  await expect.poll(async () => { const t = (await inView.boundingBox())!; return Math.round((t.width / f.width) * 100); }).toBeGreaterThanOrEqual(22);
  const t = (await inView.boundingBox())!;
  expect(t.x + t.width).toBeGreaterThan(f.x + f.width - 40); // top right
  expect(t.y).toBeLessThan(f.y + 40);
  // bringing it up (here) is bringing it up there
  await inView.click();
  await expect(pres.getByTestId("stage-thumb")).toHaveAttribute("data-open", "true");
  await expect(inView).toHaveAttribute("data-open", "true");
});

test("a window opened in the middle of the page already has the thumbnail, and the control screen has no a11y problems", async ({ page }) => {
  await next(page); await next(page); await next(page);
  const pres = await openWindow(page);
  await expect(pres.getByTestId("stage-thumb")).toBeVisible();
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});

test("the setup screen has Transition out on the page group and on the host", async ({ page }) => {
  await page.goto("/#/setup/Host");
  await expect(page.locator(".diagram svg")).toBeVisible();
  // the host: Animations tab of the ribbon
  await page.getByRole("tab", { name: "Animations" }).click();
  const host = page.getByTestId("host-out");
  await expect(host.getByLabel("Transition out of this presentation")).toHaveValue("thumbnail");
  await expect(host.getByLabel("Thumbnail corner")).toHaveValue("tr");
  await host.getByLabel("Thumbnail corner").selectOption("bl");
  await host.getByLabel("Transition out of this presentation").selectOption("fade");
  await expect(host.getByLabel("Thumbnail corner")).toHaveCount(0);
  await host.getByLabel("Transition out of this presentation").selectOption("thumbnail");
  await expect(host.getByLabel("Thumbnail corner")).toHaveValue("br"); // going back to fade forgot the corner
  // a page group
  await page.getByTestId("group-2").click();
  const editor = page.getByTestId("editor-panel");
  await expect(editor.getByLabel("Transition out of this page")).toHaveValue("fade");
  await expect(editor.getByLabel("Thumbnail corner")).toHaveCount(0);
  await editor.getByLabel("Transition out of this page").selectOption("thumbnail");
  await editor.getByLabel("Thumbnail corner").selectOption("tl");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect.poll(async () => JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  })).groups[2].page.out).toEqual({ effect: "thumbnail", corner: "tl" });
});

test("the thumbnail has no border or shadow while it shrinks, and gets them once it has arrived", async ({ page }) => {
  const pres = await openWindow(page);
  await next(page); await next(page);
  await next(page); // enter Other: the host shrinks into the corner
  const thumb = pres.getByTestId("stage-thumb");
  await expect(thumb).toBeVisible();
  // sampled in the page itself, the moment it is on screen: the shrink takes 520ms
  const early = await thumb.evaluate((el) => ({ border: getComputedStyle(el).borderTopColor, shadow: getComputedStyle(el).boxShadow, scale: new DOMMatrix(getComputedStyle(el).transform).a }));
  expect(early.scale).toBeGreaterThan(1.05); // still shrinking
  expect(early.border).toBe("rgba(0, 0, 0, 0)");
  expect(early.shadow.replace(/rgba\(0, 0, 0, 0\)|0px|\s/g, "").replace(/,/g, "")).toBe("");
  // once it has arrived: the accent border and the shadow
  await expect(thumb).toHaveCSS("border-top-color", "rgb(183, 71, 42)", { timeout: 3000 });
  expect(await thumb.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  expect(await thumb.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)).toBe(1);
});
