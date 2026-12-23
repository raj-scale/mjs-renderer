import { expect, test, type Page } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// The fly transition (Phase 43.4): the host goes out by flying to the next page. The presentation window covers itself with a frozen copy
// of what it showed, draws the new page underneath, and flies a CSS 3D camera between the two copies; then the overlay goes.
const W = 1000, H = 700;

async function setup(page: Page, mode: "animated" | "instant", seconds = 1) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "Other", "flowchart LR\n  X --> Y", [["n:X"], ["n:Y", "e:L_X_Y_0"]], { notes: true, mode });
  await seedPresentation(page, "Host", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]], { mode });
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  }));
  json.transitionOut = { effect: "fly" }; // the host goes out by flying
  json.groups.push({ id: "pg", name: "Other page", notes: "", elements: [], page: { name: "Other", effect: "fade", duration: seconds } });
  await writeOnDisk(page, "Host.json", JSON.stringify(json));
  await page.goto("/#/control/Host");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}

const next = (page: Page) => page.getByRole("button", { name: /Next/ }).click();
const prev = (page: Page) => page.getByRole("button", { name: /Prev/ }).click();
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: W, height: H });
  return pres;
}
/** The width of the outgoing copy on screen, sampled every frame until the overlay goes: it is the window at rest and narrower when the camera pulls back. */
const sampleWidths = (pres: Page, ms = 4000) =>
  pres.evaluate(
    (limit) =>
      new Promise<{ widths: number[]; phases: string[]; rect0: { x: number; y: number; w: number; h: number } | null }>((resolve) => {
        const widths: number[] = [], phases: string[] = [];
        let rect0: { x: number; y: number; w: number; h: number } | null = null;
        const t0 = performance.now();
        const tick = () => {
          const f = document.querySelector('[data-testid="flight"]');
          if (f) {
            const r = f.querySelector('[data-testid="flight-from"]')!.getBoundingClientRect();
            if (!rect0) rect0 = { x: r.x, y: r.y, w: r.width, h: r.height };
            widths.push(r.width);
            const ph = f.getAttribute("data-phase")!;
            if (phases[phases.length - 1] !== ph) phases.push(ph);
          } else if (widths.length) return resolve({ widths, phases, rect0 });
          if (performance.now() - t0 > limit) return resolve({ widths, phases, rect0 });
          requestAnimationFrame(tick);
        };
        tick();
      }),
    ms,
  );

test("entering the next page flies: the copy fills the window at first, the camera pulls back, and it lands on the new page", async ({ page }) => {
  await setup(page, "animated");
  const pres = await openWindow(page);
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  const sampling = sampleWidths(pres);
  await next(page); // enter Other
  const s = await sampling;
  expect(s.phases).toEqual(["prepare", "fly"]); // it covered the window while the new page was drawn, then flew
  expect(s.rect0!.x).toBeCloseTo(0, 0); // the frozen copy is exactly the window to start with
  expect(s.rect0!.y).toBeCloseTo(0, 0);
  expect(s.rect0!.w).toBeCloseTo(W, 0);
  expect(s.rect0!.h).toBeCloseTo(H, 0);
  expect(Math.min(...s.widths)).toBeLessThan(W * 0.85); // pulled back in the middle
  await expect(pres.getByTestId("flight")).toHaveCount(0);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  await expect(pres.locator('.canvas [data-dp-key="n:X"]')).toHaveCSS("opacity", "0"); // the page's entry step: nothing revealed yet
  await next(page);
  await expect(pres.locator('.canvas [data-dp-key="n:X"]')).toHaveCSS("opacity", "1");
});

test("going back flies the other way and lands on the host as it was left", async ({ page }) => {
  await setup(page, "animated");
  const pres = await openWindow(page);
  await next(page); await next(page); await next(page);
  await expect(pres.getByTestId("flight")).toHaveCount(0, { timeout: 6000 });
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  const sampling = sampleWidths(pres);
  await prev(page); // back to the host
  const s = await sampling;
  expect(s.phases).toEqual(["prepare", "fly"]);
  expect(Math.min(...s.widths)).toBeLessThan(W * 0.85);
  await expect(pres.getByTestId("flight")).toHaveCount(0);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  for (const k of ["n:A", "n:B", "e:L_A_B_0"]) await expect(pres.locator(`.canvas [data-dp-key="${k}"]`)).toHaveCSS("opacity", "1");
});

test("Instant mode does not fly: the page just changes", async ({ page }) => {
  await setup(page, "instant");
  const pres = await openWindow(page);
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  await expect(pres.getByTestId("flight")).toHaveCount(0);
});

test("a step pressed in the middle of a fly ends it and the window is right at the end", async ({ page }) => {
  await setup(page, "animated", 3);
  const pres = await openWindow(page);
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  await next(page); // enter Other: a three second fly
  await expect(pres.getByTestId("flight")).toBeVisible();
  await next(page); // the page's first group, at once
  await expect(pres.getByTestId("flight")).toHaveCount(0, { timeout: 8000 });
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg");
  await expect(pres.locator('.canvas [data-dp-key="n:X"]')).toHaveCSS("opacity", "1", { timeout: 5000 });
  await expect(pres.locator(".canvas")).toHaveCSS("opacity", "1");
});

test("the overlay takes no input and is ignored by the screen reader", async ({ page }) => {
  await setup(page, "animated", 2);
  const pres = await openWindow(page);
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  await next(page);
  const f = pres.getByTestId("flight");
  await expect(f).toBeVisible();
  await expect(f).toHaveAttribute("aria-hidden", "true");
  await expect(f).toHaveAttribute("data-no-draw", /.*/); // the pan and pen handlers ignore it
  await expect(f).toHaveCSS("position", "fixed");
  await expect(f).toHaveCSS("background-color", "rgb(255, 255, 255)"); // the space between the pages is white, like the pages
});

test("the setup screen offers Fly to the next page, for the host and for a page group, and saves it with nothing else", async ({ page }) => {
  await setup(page, "animated");
  await page.goto("/#/setup/Host");
  await expect(page.locator(".diagram svg")).toBeVisible();
  await page.getByRole("tab", { name: "Animations" }).click();
  const host = page.getByTestId("host-out");
  await expect(host.getByLabel("Transition out of this presentation")).toHaveValue("fly"); // the host was written with a fly
  await expect(host.getByLabel("Thumbnail corner")).toHaveCount(0); // a fly has no corner or size
  await page.getByTestId("group-2").click();
  const editor = page.getByTestId("editor-panel");
  await editor.getByLabel("Transition out of this page").selectOption("fly");
  await expect(editor.getByLabel("Thumbnail corner")).toHaveCount(0);
  await expect(editor).toContainText("1.2 seconds");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect.poll(async () => JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("Host.json")).getFile()).text();
  })).groups[2].page.out).toEqual({ effect: "fly" });
});

test("with reduced motion requested the page changes by a fade, not a fly", async ({ page }) => {
  await setup(page, "animated");
  const pres = await openWindow(page);
  await pres.emulateMedia({ reducedMotion: "reduce" });
  await next(page); await next(page);
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "host");
  const seen = pres.evaluate(() => new Promise<boolean>((resolve) => {
    let flew = false;
    const t0 = performance.now();
    const tick = () => {
      if (document.querySelector('[data-testid="flight"]')) flew = true;
      if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
      else resolve(flew);
    };
    tick();
  }));
  await next(page); // enter Other
  await expect(pres.locator(".canvas")).toHaveAttribute("data-stage", "page:pg", { timeout: 5000 });
  expect(await seen).toBe(false); // it never flew
});
