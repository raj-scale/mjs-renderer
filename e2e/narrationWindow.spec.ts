import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, freshLibrary, seedPresentation } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, references: true, mode: "instant" });
  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

const win = (page: Page) => page.getByRole("group", { name: "Narration" });
const handle = (page: Page) => page.getByRole("button", { name: /^Move the narration window/ });
const dock = (page: Page) => page.getByRole("button", { name: "Put the narration window back in the side panel" });
const box = async (page: Page) => (await win(page).boundingBox())!;

async function dragBy(page: Page, dx: number, dy: number) {
  const h = (await handle(page).boundingBox())!;
  const x = h.x + 20, y = h.y + h.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

test("the narration window starts in the side panel as a window with a title bar", async ({ page }) => {
  await expect(win(page)).toHaveAttribute("data-floating", "false");
  await expect(handle(page)).toBeVisible();
  await expect(dock(page)).toHaveCount(0); // nothing to put back yet
  await expect(page.getByTestId("narration")).toContainText("Press Next");
});

test("dragging the title bar moves it anywhere on the screen, and it stays there", async ({ page }) => {
  const home = await box(page);
  await dragBy(page, -500, 300);
  await expect(win(page)).toHaveAttribute("data-floating", "true");
  const moved = await box(page);
  expect(Math.round(moved.x - home.x)).toBe(-500);
  expect(Math.round(moved.y - home.y)).toBe(300);
  expect(Math.round(moved.width)).toBe(Math.round(home.width)); // dragging does not resize it

  await dragBy(page, 120, -80);
  const again = await box(page);
  expect(Math.round(again.x - moved.x)).toBe(120);
  expect(Math.round(again.y - moved.y)).toBe(-80);
  await expect(win(page)).toHaveCSS("position", "fixed");
});

test("it keeps showing the narration while it floats, and fades each step in", async ({ page }) => {
  await dragBy(page, -400, 200);
  for (let n = 1; n <= 3; n++) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(page.getByTestId("narration")).toHaveAttribute("data-step", String(n));
    await expect(page.getByTestId("narration")).toContainText(`Say this at step ${n}.`);
    await expect(page.getByTestId("narration")).toBeInViewport();
  }
});

test("it cannot be dragged off the screen: part of the title bar always stays reachable", async ({ page }) => {
  await dragBy(page, 3000, -3000); // far up and to the right
  let b = await box(page);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x).toBeLessThanOrEqual(1500 - 60);
  await dragBy(page, -4000, 4000); // far down and to the left
  b = await box(page);
  expect(b.x + b.width).toBeGreaterThanOrEqual(60);
  expect(b.y).toBeLessThanOrEqual(900 - 60);
  await expect(handle(page)).toBeInViewport(); // and it can still be grabbed
});

test("with the title bar focused, the arrow keys move it, and Shift moves it further; they do not step the presentation", async ({ page }) => {
  const home = await box(page);
  await handle(page).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(win(page)).toHaveAttribute("data-floating", "true");
  let b = await box(page);
  expect(Math.round(b.x - home.x)).toBe(-10);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  b = await box(page);
  expect(Math.round(b.y - home.y)).toBe(10 + 50);
  await expect(page.getByTestId("step-label")).toHaveText("Not started"); // ← and → elsewhere step the show; here they did not
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

test("a click on the title bar without dragging does not lift it out", async ({ page }) => {
  const h = (await handle(page).boundingBox())!;
  await page.mouse.click(h.x + 20, h.y + h.height / 2);
  await expect(win(page)).toHaveAttribute("data-floating", "false");
});

test("the button in the title bar puts it back in the side panel", async ({ page }) => {
  const home = await box(page);
  await dragBy(page, -450, 250);
  await expect(dock(page)).toBeVisible();
  await dock(page).click();
  await expect(win(page)).toHaveAttribute("data-floating", "false");
  const back = await box(page);
  expect(Math.abs(back.x - home.x)).toBeLessThan(2);
  expect(Math.abs(back.y - home.y)).toBeLessThan(2);
  await expect(dock(page)).toHaveCount(0);
});

test("its place is remembered after a reload", async ({ page }) => {
  await dragBy(page, -450, 250);
  const placed = await box(page);
  await page.reload();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(win(page)).toHaveAttribute("data-floating", "true");
  const after = await box(page);
  expect(Math.round(after.x)).toBe(Math.round(placed.x));
  expect(Math.round(after.y)).toBe(Math.round(placed.y));
  await dock(page).click();
  await page.reload();
  await expect(win(page)).toHaveAttribute("data-floating", "false"); // putting it back is remembered too
});

test("a size it was resized to is remembered", async ({ page }) => {
  await dragBy(page, -450, 150);
  await win(page).evaluate((e) => {
    (e as HTMLElement).style.width = "520px"; // what dragging the resize corner does
    (e as HTMLElement).style.height = "300px";
  });
  await expect.poll(async () => Math.round((await box(page)).width)).toBe(520);
  await page.waitForTimeout(300);
  await page.reload();
  await expect(win(page)).toHaveAttribute("data-floating", "true");
  const b = await box(page);
  expect(Math.round(b.width)).toBe(520);
  expect(Math.round(b.height)).toBe(300);
});

test("a saved position from a bigger screen is pulled back on screen", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("dp-narration-window", JSON.stringify({ x: 5000, y: 4000, w: 400, h: 300 })));
  await page.reload();
  await expect(win(page)).toHaveAttribute("data-floating", "true");
  const b = await box(page);
  expect(b.x).toBeLessThanOrEqual(1500 - 60);
  expect(b.y).toBeLessThanOrEqual(900 - 60);
  await expect(handle(page)).toBeInViewport();
});

test("a damaged saved position is ignored", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("dp-narration-window", '{"x":"left","y":null}'));
  await page.reload();
  await expect(win(page)).toHaveAttribute("data-floating", "false");
});

test("making the browser window smaller keeps it on screen", async ({ page }) => {
  await dragBy(page, 100, 300);
  await page.setViewportSize({ width: 700, height: 500 });
  await expect.poll(async () => { const b = await box(page); return b.x <= 700 - 60 && b.y <= 500 - 60; }).toBe(true);
  await expect(handle(page)).toBeInViewport();
});

test("it works beside the drawing controls and the full-diagram overlay (the overlay stays on top)", async ({ page }) => {
  await dragBy(page, -450, 200);
  await page.getByRole("button", { name: "Show full diagram" }).click();
  const overlay = page.getByRole("dialog", { name: "Full diagram" });
  await expect(overlay).toBeVisible();
  const z = await page.evaluate(() => ({
    nw: Number(getComputedStyle(document.querySelector(".narration-window")!).zIndex),
    ov: Number(getComputedStyle(document.querySelector(".overlay-bg")!).zIndex),
  }));
  expect(z.ov).toBeGreaterThan(z.nw);
});

test("axe finds nothing with the narration window floating", async ({ page }) => {
  await dragBy(page, -450, 200);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.waitForTimeout(500); // the narration fades in for 350 ms
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id}: ${x.help} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});

test("the narration window can be hidden, shown again, and stays hidden after a reload", async ({ page }) => {
  await expect(page.getByTestId("narration")).toBeVisible();
  await page.getByRole("button", { name: "Hide the narration window" }).click();
  await expect(page.getByTestId("narration")).toHaveCount(0);
  await expect(page.getByTestId("step-label")).toBeVisible(); // the rest of the screen still works
  await page.reload();
  await expect(page.getByTestId("narration")).toHaveCount(0);
  await page.getByTestId("show-narration").click();
  await expect(page.getByTestId("narration")).toBeVisible();
  await expect(page.getByTestId("show-narration")).toHaveCount(0);
});

test("the Sequence list is collapsed by default, opens on click, and the choice is remembered", async ({ page }) => {
  const seq = page.getByTestId("sequence");
  await expect(seq.getByRole("heading", { name: /^Sequence \(8\)/ })).toBeVisible();
  await expect(page.getByTestId("steps")).toBeHidden();
  await seq.locator("summary").click();
  await expect(page.getByTestId("steps")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("steps")).toBeVisible(); // remembered
  await page.getByTestId("sequence").locator("summary").click();
  await expect(page.getByTestId("steps")).toBeHidden();
});
