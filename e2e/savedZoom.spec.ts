import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, diskFiles, freshLibrary, save, seedPresentation, selectGroup, writeNarration, hideFullscreenHint } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await freshLibrary(page);
  await seedPresentation(page, "sample", SAMPLE, SAMPLE_GROUPS, { notes: true, mode: "instant" });
});

const readout = (page: Page) => page.getByTestId("zoom-readout");
const saved = (page: Page) => page.getByTestId("saved-zoom");
const saveButton = (page: Page) => page.getByRole("button", { name: "Save state", exact: true });
const clearButton = (page: Page) => page.getByRole("button", { name: "Clear saved state" });
const fileZoom = async (page: Page, name = "sample") => JSON.parse((await diskFiles(page))[`${name}.json`]).zoom as number | undefined;
/** The diagram's zoom as drawn: its on-screen width over its natural width. */
const drawnZoom = (p: Page) => p.evaluate(() => { const s = document.querySelector<SVGSVGElement>(".present .static-diagram svg")!; return s.getBoundingClientRect().width / s.viewBox.baseVal.width; });

async function present(page: Page, name = "sample") {
  await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}
async function openWindow(page: Page) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /(Open|Reopen) presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1000, height: 700 });
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await hideFullscreenHint(pres);
  await pres.waitForTimeout(300);
  return pres;
}
const open_ = openWindow;
async function zoomTo(pres: Page, page: Page, presses: number) {
  for (let i = 0; i < presses; i++) await pres.keyboard.press("+");
  await expect.poll(() => readout(page).textContent()).not.toBe("100%");
  await pres.waitForTimeout(500);
}

test("the control screen shows the presentation window's zoom and keeps it up to date", async ({ page }) => {
  await present(page);
  await expect(readout(page)).toHaveText("—"); // no window yet
  await expect(saveButton(page)).toBeDisabled();
  const pres = await openWindow(page);
  await expect(readout(page)).toHaveText("100%");
  await pres.keyboard.press("+");
  await expect(readout(page)).toHaveText("125%");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(readout(page)).toHaveText("156%");
  await page.getByRole("button", { name: "Zoom out" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(readout(page)).toHaveText("100%");
  await pres.evaluate(() => window.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, clientX: 400, clientY: 300, deltaY: -150, cancelable: true })));
  await expect.poll(() => readout(page).textContent()).not.toBe("100%"); // wheel and pinch zoom are reported too
  await pres.close();
  await expect(readout(page)).toHaveText("—"); // and it is forgotten when the window goes
});

test("the wheel and the + - 0 keys on the control screen zoom the presentation window", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  await expect(readout(page)).toHaveText("100%");
  const frame = page.getByTestId("partial-view");
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -200); // spinning the wheel over the audience view on this screen
  await expect.poll(() => readout(page).textContent()).not.toBe("100%");
  expect(await drawnZoom(pres)).toBeGreaterThan(1.2);
  await page.keyboard.press("0"); // reset, from the control screen's keyboard
  await expect(readout(page)).toHaveText("100%");
  await page.keyboard.press("+");
  await expect(readout(page)).toHaveText("125%");
  await page.keyboard.press("-");
  await expect(readout(page)).toHaveText("100%");
});

test("clicking an element in the audience view opens a menu to highlight it with a shadow, on both screens, and to remove it", async ({ page }) => {
  await present(page);
  const pres = await open_(page);
  await page.getByRole("button", { name: "Next" }).click();
  const key = '[data-dp-key="n:A"]';
  const shadow = (p: Page) => p.locator(`.static-diagram ${key}`).first().evaluate((e) => getComputedStyle(e).filter);
  await expect.poll(() => shadow(pres)).toBe("none");

  await page.getByTestId("partial-view").locator(key).first().click();
  const menu = page.getByRole("menu");
  await menu.getByRole("menuitem", { name: "Highlight", exact: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect.poll(() => shadow(pres)).toContain("drop-shadow"); // on the presentation window
  expect(await page.getByTestId("partial-view").locator(key).first().evaluate((e) => getComputedStyle(e).filter)).toContain("drop-shadow"); // and here

  // two highlights: each one is removed on its own, from the list (also works for an element that is not on screen)
  await page.getByTestId("partial-view").locator('[data-dp-key="n:B"]').first().click();
  await page.getByRole("menuitem", { name: "Highlight", exact: true }).click();
  await expect(page.getByTestId("highlight-list").locator("li")).toHaveCount(2);
  await page.getByTestId("highlight-list").getByRole("button", { name: /Remove highlight from/ }).last().click();
  await expect(page.getByTestId("highlight-list").locator("li")).toHaveCount(1);
  await expect.poll(() => shadow(pres)).toContain("drop-shadow"); // A is still highlighted

  await page.getByTestId("partial-view").locator(key).first().click(); // and from the menu on the element itself
  await page.getByRole("menuitem", { name: "Remove highlight" }).click();
  await expect.poll(() => shadow(pres)).toBe("none");
  await expect(page.getByTestId("highlight-list")).toHaveCount(0);

  await page.getByTestId("partial-view").locator(key).first().click();
  await page.keyboard.press("Escape"); // closes without changing anything
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("an arrow can be animated from the menu with dots or dashes on both screens, and stopped", async ({ page }) => {
  await present(page);
  const pres = await open_(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  const key = await pres.evaluate(() => [...document.querySelectorAll<SVGElement>('.static-diagram path[data-dp-key^="e:"]')].find((e) => getComputedStyle(e).opacity === "1")!.getAttribute("data-dp-key")!);
  const arrow = (p: Page) => p.locator(`.static-diagram path[data-dp-key="${key}"]`).first();
  const hit = page.getByTestId("partial-view").locator(`[data-hit-for="${key}"], path[data-dp-key="${key}"]`).first();

  await hit.click({ force: true });
  await expect(page.getByRole("menuitem", { name: "Animate ▸" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Animate ▸" }).click();
  await page.getByRole("menuitem", { name: "Dots" }).click();
  await expect(pres.locator(".static-diagram path.dp-flow-dots")).toHaveCount(1);
  await expect(page.getByTestId("partial-view").locator("path.dp-flow-dots")).toHaveCount(1);
  expect(await pres.locator(".static-diagram path.dp-flow-dots").evaluate((e) => getComputedStyle(e).animationName)).toBe("dp-flow");

  await hit.click({ force: true });
  await page.getByRole("menuitem", { name: "Animate ▸" }).click();
  await page.getByRole("menuitem", { name: "Dashed" }).click();
  await expect(pres.locator(".static-diagram path.dp-flow-dots")).toHaveCount(0);
  await expect(arrow(pres)).toHaveAttribute("data-flow", "dashed");
  expect(await arrow(pres).evaluate((e) => getComputedStyle(e).animationName)).toBe("dp-flow");
  await expect(page.getByTestId("flow-list").locator("li")).toHaveCount(1);

  await page.getByTestId("flow-list").getByRole("button", { name: /Stop animating/ }).click();
  await expect(arrow(pres)).not.toHaveAttribute("data-flow", "dashed");
  await expect(page.getByTestId("flow-list")).toHaveCount(0);

  await page.getByTestId("partial-view").locator('g.node[data-dp-key]').first().click(); // a node has no Animate option
  await expect(page.getByRole("menuitem", { name: "Animate ▸" })).toHaveCount(0);
});

test("Auto highlight and Arrow animation emphasise only the newest group, and let go of the earlier one", async ({ page }) => {
  await present(page);
  const pres = await open_(page);
  const marked = (attr: string) => pres.evaluate((a) => [...document.querySelectorAll<SVGElement>(`.static-diagram [${a}]`)].map((e) => e.dataset.dpKey!).sort().join(","), attr);
  const next = page.getByRole("button", { name: "Next" });

  await next.click();
  expect(await marked("data-highlight")).toBe(""); // switches are off by default
  await page.getByLabel("Auto highlight").check();
  await page.getByLabel("Arrow animation").check();
  const first = SAMPLE_GROUPS[0];
  await expect.poll(() => marked("data-highlight")).toBe([...first].sort().join(","));
  await expect.poll(() => marked("data-flow")).toBe(first.filter((k) => k.startsWith("e:")).sort().join(","));

  await next.click(); // the next group: the first group's emphasis is gone
  const second = SAMPLE_GROUPS[1];
  await expect.poll(() => marked("data-highlight")).toBe([...second].sort().join(","));
  await expect.poll(() => marked("data-flow")).toBe(second.filter((k) => k.startsWith("e:")).sort().join(","));

  await page.getByLabel("Auto highlight").uncheck();
  await expect.poll(() => marked("data-highlight")).toBe("");
  await page.getByLabel("Arrow animation").uncheck();
  await expect.poll(() => marked("data-flow")).toBe("");
});

test("Save state writes the zoom into the presentation's JSON, says so, and is disabled when there is nothing new to save", async ({ page }) => {
  await present(page);
  expect(await fileZoom(page)).toBeUndefined();
  await expect(saved(page)).toHaveText("No saved zoom (opens at 100%)");
  const pres = await openWindow(page);
  await expect(saveButton(page)).toBeDisabled(); // at 100%, the default, so nothing to save
  await zoomTo(pres, page, 2);
  await expect(readout(page)).toHaveText("156%");
  await expect(saveButton(page)).toBeEnabled();
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  expect(await fileZoom(page)).toBe(1.563); // 1.25 squared, rounded to a thousandth
  await expect(saveButton(page)).toBeDisabled(); // already the saved zoom
  await expect(clearButton(page)).toBeVisible();
  await pres.keyboard.press("+");
  await expect(readout(page)).toHaveText("195%");
  await expect(saveButton(page)).toBeEnabled(); // a different zoom can be saved
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 195%");
  expect(await fileZoom(page)).toBe(1.953);
});

test("the next time the presentation window opens it starts at the saved zoom, centered", async ({ page }) => {
  await present(page);
  let pres = await openWindow(page);
  await zoomTo(pres, page, 2);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  await pres.close();
  await expect(readout(page)).toHaveText("—");

  pres = await openWindow(page);
  await expect(readout(page)).toHaveText("156%"); // straight away, with no step through 100%
  expect(Math.abs((await drawnZoom(pres)) - 1.563)).toBeLessThan(0.01);
  // and centred
  const off = await pres.evaluate(() => { const r = document.querySelector(".present .static-diagram svg")!.getBoundingClientRect(); return { dx: r.left + r.width / 2 - innerWidth / 2, dy: r.top + r.height / 2 - innerHeight / 2 }; });
  expect(Math.abs(off.dx)).toBeLessThan(3);
  expect(Math.abs(off.dy)).toBeLessThan(3);
});

test("it also opens at the saved zoom from the library and from the edit screen", async ({ page }) => {
  await present(page);
  const first = await openWindow(page);
  await zoomTo(first, page, 3);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 195%");
  await page.getByRole("button", { name: "End presentation", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await expect(page).toHaveURL(/#\/library/);

  await page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Present ▶" }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect(readout(page)).toHaveText("195%");
  expect(Math.abs((await drawnZoom(pres)) - 1.953)).toBeLessThan(0.01);
});

test("reloading the presentation window returns to the saved zoom; a zoom set afterwards is only for this session", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  await zoomTo(pres, page, 1);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 125%");

  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  await expect(readout(page)).toHaveText("195%"); // changed for now
  await page.getByRole("button", { name: "Next ▶" }).click(); // stepping, mode changes, and re-sent snapshots never reset it
  await page.getByLabel("Reveal style").selectOption("animated");
  await pres.waitForTimeout(1200); // the window asks for a snapshot every second until it has one, and then stops
  await expect(readout(page)).toHaveText("195%");
  expect(await fileZoom(page)).toBe(1.25); // the file still says 125%

  await pres.reload();
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await expect(readout(page)).toHaveText("125%");
  expect(Math.abs((await drawnZoom(pres)) - 1.25)).toBeLessThan(0.01);
});

test("Reset view goes back to the saved zoom, or to 100% when none is saved", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  await zoomTo(pres, page, 3);
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(readout(page)).toHaveText("100%"); // nothing saved: the default
  await zoomTo(pres, page, 2);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  await pres.keyboard.press("+");
  await expect(readout(page)).toHaveText("195%");
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(readout(page)).toHaveText("156%"); // the saved one
  await pres.keyboard.press("-");
  await pres.keyboard.press("-");
  await pres.keyboard.press("0"); // the key does the same
  await expect(readout(page)).toHaveText("156%");
  await expect(page.getByRole("button", { name: "Reset view" })).toHaveAttribute("title", /saved zoom \(156%\)/);
});

test("Clear removes the saved zoom from the file, and the window opens at 100% again", async ({ page }) => {
  await present(page);
  let pres = await openWindow(page);
  await zoomTo(pres, page, 2);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  await clearButton(page).click();
  await expect(saved(page)).toHaveText("No saved zoom (opens at 100%)");
  expect(await fileZoom(page)).toBeUndefined();
  expect("zoom" in JSON.parse((await diskFiles(page))["sample.json"])).toBe(false); // the key is gone, not set to something
  await expect(clearButton(page)).toHaveCount(0);
  await expect(readout(page)).toHaveText("156%"); // the window itself is left as it is
  await pres.close();
  pres = await openWindow(page);
  await expect(readout(page)).toHaveText("100%");
});

test("each presentation keeps its own saved zoom", async ({ page }) => {
  await seedPresentation(page, "second", "flowchart LR\n  A --> B", [["n:A", "n:B", "e:L_A_B_0"]], { mode: "instant" });
  await present(page, "sample");
  let pres = await openWindow(page);
  await zoomTo(pres, page, 2);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  await page.getByRole("button", { name: "End presentation", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End presentation" }).click();
  await expect(page).toHaveURL(/#\/library/);

  await present(page, "second"); // never saved
  await expect(saved(page)).toHaveText("No saved zoom (opens at 100%)");
  pres = await openWindow(page);
  await expect(readout(page)).toHaveText("100%");
  expect(await fileZoom(page, "second")).toBeUndefined();
  expect(await fileZoom(page, "sample")).toBe(1.563);
});

test("editing the presentation afterwards keeps the saved zoom, and the JSON view shows it", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  await zoomTo(pres, page, 2);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 156%");
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await writeNarration(page, 1, "Edited after saving the zoom.");
  await page.getByRole("button", { name: "Show JSON" }).click();
  await expect(page.getByTestId("json-text")).toContainText('"zoom": 1.563');
  await save(page);
  expect(await fileZoom(page)).toBe(1.563);
  expect(JSON.parse((await diskFiles(page))["sample.json"]).groups[0].notes).toBe("Edited after saving the zoom.");
  await selectGroup(page, 1);
  await expect(page.getByTestId("json-text").locator(".j-key", { hasText: '"zoom"' })).toBeVisible();
});

test("saving does not undo edits that were saved from the editor in the meantime", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  await zoomTo(pres, page, 1);
  // someone edits the narration on disk while the control screen is open
  const meta = JSON.parse((await diskFiles(page))["sample.json"]);
  meta.groups[0].notes = "Changed on disk while presenting.";
  await page.evaluate(async (text) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const w = await (await dir.getFileHandle("sample.json", { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }, JSON.stringify(meta, null, 2));
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 125%");
  const after = JSON.parse((await diskFiles(page))["sample.json"]);
  expect(after.zoom).toBe(1.25);
  expect(after.groups[0].notes).toBe("Changed on disk while presenting."); // the zoom was merged into the latest file
});

test("a saved zoom outside 25% to 400% makes the file unreadable rather than being trusted", async ({ page }) => {
  const meta = JSON.parse((await diskFiles(page))["sample.json"]);
  meta.zoom = 9;
  await page.evaluate(async (text) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const w = await (await dir.getFileHandle("sample.json", { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }, JSON.stringify(meta, null, 2));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("row", { name: /sample/ })).toContainText(/Invalid metadata/);
  await expect(page.getByRole("row", { name: /sample/ }).getByRole("button", { name: "Present" })).toBeDisabled();
});

test("the zoom controls pass an accessibility scan, with and without a saved zoom", async ({ page }) => {
  await present(page);
  const pres = await openWindow(page);
  const scan = async () => (await new AxeBuilder({ page }).include(".view-buttons").include(".zoom-save").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(await scan()).toEqual([]);
  await zoomTo(pres, page, 1);
  await saveButton(page).click();
  await expect(saved(page)).toHaveText("Saved zoom: 125%");
  expect(await scan()).toEqual([]);
});

test("dragging a node in the audience view moves it on both screens, arrows follow, and Reset positions puts it back (E5-S13)", async ({ page }) => {
  await present(page);
  const pres = await open_(page);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await pres.waitForTimeout(1200); // the window glides to the newest group
  // pick a revealed node that is inside the audience view's frame, and an arrow that touches it
  const pick = await page.evaluate(() => {
    const frame = document.querySelector('[data-testid="partial-view"]')!.getBoundingClientRect();
    for (const g of document.querySelectorAll<SVGElement>('[data-testid="partial-view"] g.node[data-dp-key]')) {
      const r = g.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx > frame.left + 20 && cx < frame.right - 120 && cy > frame.top + 20 && cy < frame.bottom - 120 && getComputedStyle(g).opacity !== "0") return g.getAttribute("data-dp-key")!;
    }
    return null;
  });
  expect(pick).not.toBeNull();
  const nid = pick!.slice(2);
  const node = page.getByTestId("partial-view").locator(`[data-dp-key="${pick}"]`).first();
  const info = (p: Page) =>
    p.evaluate((nid) => ({
      t: document.querySelector(".static-diagram")!.querySelector(`[data-dp-key='n:${nid}']`)!.getAttribute("transform"),
      d: [...document.querySelector(".static-diagram")!.querySelectorAll("path[data-dp-key^='e:L_']")]
        .filter((e) => { const k = e.getAttribute("data-dp-key")!; return k.startsWith(`e:L_${nid}_`) || new RegExp(`_${nid}_\\d+$`).test(k); })
        .map((e) => e.getAttribute("d")).join("|"),
    }), nid);
  const before = await info(page);
  const box = (await node.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 10, { steps: 5 });
  await page.mouse.move(x + 80, y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("menu")).toHaveCount(0); // a drag is not a click

  const after = await info(page);
  expect(after.t).not.toBe(before.t);
  expect(after.d).not.toBe(before.d); // the arrow was re-routed
  await expect.poll(async () => (await info(pres)).t).toBe(after.t); // same on the presentation window
  expect((await info(pres)).d).toBe(after.d);

  // a re-routed arrow stays solid: the layout's own "0 0 32 4" dash pattern is not carried onto the new path
  const dashes = await page.evaluate((nid) => [...document.querySelector(".static-diagram")!.querySelectorAll<SVGElement>("path[data-dp-key^='e:L_']")].filter((e) => e.getAttribute("data-dp-key")!.includes(`${nid}_`) || e.getAttribute("data-dp-key")!.endsWith(`_${nid}_0`)).map((e) => e.style.strokeDasharray), nid);
  expect(dashes.length).toBeGreaterThan(0);
  for (const d of dashes) expect(d).not.toMatch(/^0[ ,]+0/);

  await page.getByRole("button", { name: "Reset positions" }).click();
  await expect.poll(async () => (await info(pres)).t).toBe(before.t);
  expect(await info(page)).toEqual(before);
});

test("Save positions writes them to the file; they come back with their layout and Clear removes them (E5-S13)", async ({ page }) => {
  await present(page);
  const pres = await open_(page);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await pres.waitForTimeout(1200);
  const pick = await page.evaluate(() => {
    const frame = document.querySelector('[data-testid="partial-view"]')!.getBoundingClientRect();
    for (const g of document.querySelectorAll<SVGElement>('[data-testid="partial-view"] g.node[data-dp-key]')) {
      const r = g.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx > frame.left + 20 && cx < frame.right - 120 && cy > frame.top + 20 && cy < frame.bottom - 120 && getComputedStyle(g).opacity !== "0") return g.getAttribute("data-dp-key")!;
    }
    return null;
  });
  const node = page.getByTestId("partial-view").locator(`[data-dp-key="${pick}"]`).first();
  const tf = () => node.evaluate((e) => e.getAttribute("transform"));
  const original = await tf();
  const box = (await node.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 20, { steps: 8 });
  await page.mouse.up();
  const moved = await tf();
  expect(moved).not.toBe(original);

  await expect(page.getByTestId("saved-positions")).toContainText("Not saved");
  await page.getByRole("button", { name: "Save positions" }).click();
  await expect(page.getByTestId("saved-positions")).toContainText("Saved positions are applied");
  const onDisk = JSON.parse((await diskFiles(page))["sample.json"]);
  expect(onDisk.positions.layout).toBe("written");
  expect(Object.keys(onDisk.positions.offsets)).toContain(pick);
  expect(onDisk.zoom).toBeUndefined();

  // another layout starts with nothing moved; coming back restores the saved ones
  await page.getByLabel("Layout").selectOption("horizontal");
  await expect(page.getByRole("heading", { name: /Moved elements/ })).toHaveCount(0);
  await page.getByLabel("Layout").selectOption("written");
  const xy = (t: string | null) => t!.match(/-?[\d.]+/g)!.map(Number);
  await expect.poll(async () => Math.max(...xy(await tf()).map((v, i) => Math.abs(v - xy(moved)[i])))).toBeLessThan(0.2); // saved to a tenth of a unit

  await page.getByRole("button", { name: "Clear saved positions" }).click();
  await expect.poll(async () => JSON.parse((await diskFiles(page))["sample.json"]).positions).toBeUndefined();
});

test("a node can be dragged even with no presentation window open, and a plain click still opens the menu (E5-S13)", async ({ page }) => {
  await present(page);
  await page.getByRole("button", { name: "Next" }).click();
  const pick = await page.evaluate(() => {
    const frame = document.querySelector('[data-testid="partial-view"]')!.getBoundingClientRect();
    for (const g of document.querySelectorAll<SVGElement>('[data-testid="partial-view"] g.node[data-dp-key]')) {
      const r = g.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx > frame.left + 5 && cx < frame.right - 5 && cy > frame.top + 5 && cy < frame.bottom - 5 && getComputedStyle(g).opacity !== "0") return g.getAttribute("data-dp-key")!;
    }
    return null;
  });
  expect(pick).not.toBeNull();
  const node = page.getByTestId("partial-view").locator(`[data-dp-key="${pick}"]`).first();
  const before = await node.evaluate((e) => e.getAttribute("transform"));
  const box = (await node.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 15, { steps: 6 });
  await page.mouse.up();
  expect(await node.evaluate((e) => e.getAttribute("transform"))).not.toBe(before);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await node.click(); // no movement: the menu
  await expect(page.getByRole("menu")).toBeVisible();
});

test("the diagram is not clipped at its original box, so a node can be dragged past it (E5-S13)", async ({ page }) => {
  await present(page);
  await page.getByRole("button", { name: "Next" }).click();
  expect(await page.getByTestId("partial-view").locator(".static-diagram svg").evaluate((s) => getComputedStyle(s).overflow)).toBe("visible");
});

// Phase 67: Save state keeps the control screen's other settings with the presentation.
test("Save state also saves the other settings, and they come back even when the browser's own memory is gone", async ({ page }) => {
  await present(page);
  await expect(saveButton(page)).toBeDisabled();
  await page.getByTestId("footnotes-toggle").uncheck();
  await page.getByLabel("Auto highlight").check();
  await expect(saveButton(page)).toBeEnabled();
  await saveButton(page).click();
  await expect(page.getByTestId("saved-state")).toHaveText("Settings saved");
  const state = JSON.parse((await diskFiles(page))["sample.json"]).state;
  expect(state.footnotes).toBe(false);
  expect(state.autoHighlight).toBe(true);
  await expect(saveButton(page)).toBeDisabled();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId("footnotes-toggle")).not.toBeChecked();
  await expect(page.getByLabel("Auto highlight")).toBeChecked();
  await clearButton(page).click();
  await expect(page.getByTestId("saved-state")).toHaveText("No saved settings");
  expect(JSON.parse((await diskFiles(page))["sample.json"]).state).toBeUndefined();
});
