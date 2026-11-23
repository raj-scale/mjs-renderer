import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { diskFiles, freshLibrary, makeGroup, newPresentation, renameGroup, save, selectGroup, writeOnDisk } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
});

const LABELLED = ["request-flow", "user-signup", "incident-response"] as const;
/**
 * A sample's presentation as shipped. The samples folder can also be used as a library, so a sample's file may carry
 * a presenter's own hand-placed labels or switches. Those are deliberately allowed to cover things, so the tests of
 * *automatic* placement start from the labels alone.
 */
const meta = (name: string) => {
  const m = JSON.parse(fs.readFileSync(`samples/${name}.json`, "utf8"));
  for (const g of m.groups) {
    delete g.labelOffset;
    delete g.showLabel;
  }
  return m;
};

async function installSample(page: Page, name: string) {
  await writeOnDisk(page, `${name}.mmd`, fs.readFileSync(`samples/${name}.mmd`, "utf8"));
  await writeOnDisk(page, `${name}.json`, JSON.stringify(meta(name), null, 2));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
}
async function control(page: Page, name: string) {
  await installSample(page, name);
  await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
}
async function openWindow(page: Page, size = { width: 1100, height: 800 }) {
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize(size);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible();
  await pres.getByRole("button", { name: "Hide this hint" }).click();
  return pres;
}

/**
 * Runs in the page. Returns what the visible label (inside `root`) overlaps, and where it is. It checks against
 * every node, edge label, subgraph title and border, and the actual line of every edge, revealed or not.
 */
const inspect = (root: string) => (selector: string) => {
  const container = document.querySelector(selector)!;
  const label = container.querySelector<SVGGElement>('[data-testid="group-label"]');
  if (!label) return null;
  const box = label.querySelector("text")!.getBoundingClientRect();
  const svg = container.querySelector<SVGSVGElement>(".static-diagram svg, .diagram-host svg")!;
  const hit = (b: DOMRect, pad = 0) => box.left < b.right + pad && box.right > b.left - pad && box.top < b.bottom + pad && box.bottom > b.top - pad;
  const problems: string[] = [];
  svg.querySelectorAll("g.node").forEach((n) => hit(n.getBoundingClientRect()) && problems.push(`node ${n.id}`));
  svg.querySelectorAll("g.edgeLabel").forEach((n) => { const b = n.getBoundingClientRect(); if (b.width > 0 && hit(b)) problems.push("edge label"); });
  svg.querySelectorAll("g.cluster").forEach((c) => {
    const title = c.querySelector(".cluster-label")?.getBoundingClientRect();
    if (title && hit(title)) problems.push(`subgraph title ${c.id}`);
    const r = c.querySelector(":scope > rect")!.getBoundingClientRect();
    if (hit(r)) { // touching the box is fine only if the label is wholly inside it, away from the border
      const wholly = box.left > r.left + 4 && box.right < r.right - 4 && box.top > r.top + 4 && box.bottom < r.bottom - 4;
      if (!wholly) problems.push(`subgraph border ${c.id}`);
    }
  });
  svg.querySelectorAll<SVGPathElement>(".edgePaths path[data-id]").forEach((p) => {
    const m = p.getScreenCTM()!;
    const len = p.getTotalLength();
    for (let at = 0; at <= len; at += 2) {
      const q = p.getPointAtLength(at);
      const x = m.a * q.x + m.c * q.y + m.e, y = m.b * q.x + m.d * q.y + m.f;
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) { problems.push(`edge ${p.getAttribute("data-id")}`); break; }
    }
  });
  const textEl = label.querySelector("text")!;
  return {
    problems,
    text: textEl.textContent ?? "",
    lines: label.querySelectorAll("tspan").length,
    stroke: label.getAttribute("data-color"),
    placement: label.getAttribute("data-placement"),
    dimmed: label.getAttribute("data-dimmed"),
    visibleRects: [...label.querySelectorAll("rect")].filter((r) => r.getAttribute("fill") !== "transparent" && r.getAttribute("data-hit") !== "true").length,
    fontSize: parseFloat(textEl.getAttribute("font-size") ?? "0"),
    box: box.toJSON(),
    count: container.querySelectorAll('[data-testid="group-label"]').length,
  };
};
type Seen = { problems: string[]; text: string; lines: number; stroke: string; placement: string; dimmed: string; visibleRects: number; fontSize: number; box: DOMRect; count: number };
const looking = (page: Page, selector: string) => page.evaluate(inspect("") as never, selector) as Promise<null | Seen>;
const labelCount = (page: Page, selector: string) => page.evaluate((s) => document.querySelector(s)!.querySelectorAll('[data-testid="group-label"]').length, selector);

/** Distance in screen pixels between the label and the group's nodes (0 when they touch). */
const gapToGroup = (page: Page, selector: string, keys: string[]) =>
  page.evaluate(({ selector, keys }) => {
    const container = document.querySelector(selector)!;
    const box = container.querySelector('[data-testid="group-label"] text')!.getBoundingClientRect();
    let best = Infinity;
    // the group's nodes, or if it only has edges, those edges
    const measured = keys.some((k) => !k.startsWith("e:")) ? keys.filter((k) => !k.startsWith("e:")) : keys;
    for (const k of measured) {
      const el = container.querySelector(`[data-dp-key="${k}"]`);
      if (!el) continue;
      const b = el.getBoundingClientRect();
      const dx = Math.max(b.left - box.right, box.left - b.right, 0), dy = Math.max(b.top - box.bottom, box.top - b.bottom, 0);
      best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
  }, { selector, keys });

test("a group's label is shown on the presentation window when the group becomes active, and only that one", async ({ page }) => {
  await control(page, "request-flow");
  const pres = await openWindow(page);
  const m = meta("request-flow");
  await expect(pres.getByTestId("group-label")).toHaveCount(0); // nothing at step 0
  for (let n = 1; n <= m.groups.length; n++) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(pres.getByTestId("group-label")).toHaveCount(1); // never two at once: the old one is gone
    await expect(pres.getByTestId("group-label")).toHaveAttribute("data-group", m.groups[n - 1].id);
    expect((await looking(pres, ".present .stack"))!.text).toBe(m.groups[n - 1].label);
  }
  for (let n = m.groups.length - 1; n >= 1; n--) {
    await page.keyboard.press("ArrowLeft");
    await expect(pres.getByTestId("group-label")).toHaveCount(1);
    await expect(pres.getByTestId("group-label")).toHaveAttribute("data-group", m.groups[n - 1].id);
  }
  await page.keyboard.press("ArrowLeft");
  await expect(pres.getByTestId("group-label")).toHaveCount(0); // back at the start
});

test("the control screen's audience view shows the same label, and the layer is hidden from screen readers", async ({ page }) => {
  await control(page, "user-signup");
  const m = meta("user-signup");
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("partial-view").getByTestId("group-label")).toHaveCount(1);
  expect((await looking(page, '[data-testid="partial-view"]'))!.text).toBe(m.groups[1].label);
  await expect(page.getByTestId("partial-view").getByTestId("group-label-layer")).toHaveAttribute("aria-hidden", "true");
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("partial-view").getByTestId("group-label")).toHaveCount(1);
  expect((await looking(page, '[data-testid="partial-view"]'))!.text).toBe(m.groups[2].label);
});

for (const name of LABELLED) {
  for (const layout of ["written", "horizontal", "vertical"] as const) {
    test(`${name} (${layout} layout): on every step the label covers nothing and sits close to its group`, async ({ page }) => {
      test.setTimeout(90_000);
      await control(page, name);
      const pres = await openWindow(page, { width: 1300, height: 900 });
      await page.getByLabel("Layout").selectOption(layout);
      await pres.waitForTimeout(700);
      const m = meta(name);
      for (let n = 1; n <= m.groups.length; n++) {
        await page.getByRole("button", { name: "Next ▶" }).click();
        await expect(pres.getByTestId("group-label")).toHaveAttribute("data-group", m.groups[n - 1].id);
        const here = await looking(pres, ".present .stack");
        expect(here!.problems, `${name} step ${n} "${m.groups[n - 1].label}" on the presentation window`).toEqual([]);
        const control = await looking(page, '[data-testid="partial-view"]');
        expect(control!.problems, `${name} step ${n} on the control screen`).toEqual([]);
        const gap = await gapToGroup(pres, ".present .stack", m.groups[n - 1].elements);
        expect(gap, `${name} step ${n}: label is ${Math.round(gap)}px from its group`).toBeLessThan(160);
        expect(here!.stroke).toBe(m.groups[n - 1].color); // tied to its group by color
        expect(here!.visibleRects, "plain text, no box").toBe(0);
        expect(here!.fontSize).toBeGreaterThan(16); // larger than the diagram's own text
      }
    });
  }
}

test("in the setup editor the selected group's label appears beside it and covers nothing", async ({ page }) => {
  await installSample(page, "incident-response");
  await page.goto("/#/setup/incident-response");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  const m = meta("incident-response");
  await expect(page.getByTestId("group-label")).toHaveCount(0); // nothing is selected
  for (let n = 1; n <= m.groups.length; n++) {
    await selectGroup(page, n);
    await expect(page.getByTestId("group-label")).toHaveAttribute("data-group", m.groups[n - 1].id);
    await expect(page.getByTestId("group-label")).toHaveCount(1);
    const here = await looking(page, ".diagram");
    expect(here!.problems, `group ${n} "${m.groups[n - 1].label}"`).toEqual([]);
  }
  await page.getByRole("checkbox", { name: "Show full diagram" }).check(); // also in the full diagram
  const full = await looking(page, ".diagram");
  expect(full!.problems).toEqual([]);
  await page.getByRole("tab", { name: /References/ }).click();
  await expect(page.getByTestId("group-label")).toHaveCount(0);
});

test("the label is edited in the group editor, saved with the group, and removed from the file when cleared", async ({ page }) => {
  await newPresentation(page, "lab", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await makeGroup(page, ["n:C", "e:L_B_C_0"]);
  await expect(page.getByTestId("group-label")).toHaveCount(0); // no label yet

  await selectGroup(page, 1);
  await page.getByLabel("Label of group 1").fill("Start here");
  await expect(page.getByTestId("group-label")).toHaveCount(1);
  await expect(page.getByTestId("group-label")).toContainText("Start here");
  await expect(page.getByTestId("group-0").getByLabel("Has a label")).toBeVisible();
  await expect(page.getByTestId("group-1").getByLabel("Has a label")).toHaveCount(0);

  await selectGroup(page, 2); // a group without a label shows none, and the first one's is gone
  await expect(page.getByTestId("group-label")).toHaveCount(0);

  await save(page);
  let saved = JSON.parse((await diskFiles(page))["lab.json"]);
  expect(saved.groups[0].label).toBe("Start here");
  expect("label" in saved.groups[1]).toBe(false);

  await selectGroup(page, 1);
  await page.getByLabel("Label of group 1").fill("");
  await expect(page.getByTestId("group-label")).toHaveCount(0);
  await save(page);
  saved = JSON.parse((await diskFiles(page))["lab.json"]);
  expect("label" in saved.groups[0]).toBe(false); // cleared labels are not written at all
});

test("a label is one line of plain text, larger than the diagram's text, with no box; the field stops at 60 characters", async ({ page }) => {
  await newPresentation(page, "wrap", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:B", "e:L_A_B_0"]);
  await makeGroup(page, ["n:A"]);
  await selectGroup(page, 1);
  await page.getByLabel("Label of group 1").fill("A reasonably long label that stays on one line");
  const here = await looking(page, ".diagram");
  expect(here!.lines).toBe(0); // one text, never wrapped into several lines
  expect(here!.visibleRects).toBe(0); // no box around it
  expect(here!.problems).toEqual([]);
  const nodeFont = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".diagram g.node span, .diagram g.node p")!).fontSize));
  expect(here!.fontSize).toBeGreaterThan(nodeFont); // larger than the rest of the text
  expect(await page.getByTestId("group-label").locator("text").evaluate((t) => getComputedStyle(t).fontWeight)).toBe("700");
  await page.getByLabel("Label of group 1").fill("x ".repeat(100));
  expect((await page.getByLabel("Label of group 1").inputValue()).length).toBe(60);
  await page.getByLabel("Label of group 1").fill("one\ntwo"); // an input cannot hold a line break; pasted ones become spaces
  expect(await page.getByLabel("Label of group 1").inputValue()).not.toContain("\n");
});

test("the label grows and shrinks with the diagram when zooming, and stays beside the group", async ({ page }) => {
  await control(page, "request-flow");
  const pres = await openWindow(page);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1);
  await pres.waitForTimeout(700);
  const w = async () => (await looking(pres, ".present .stack"))!.box.width;
  const w0 = await w();
  await pres.keyboard.press("+");
  await pres.keyboard.press("+");
  await pres.waitForTimeout(700);
  expect(Math.abs((await w()) / w0 - 1.5625)).toBeLessThan(0.03);
  expect((await looking(pres, ".present .stack"))!.problems).toEqual([]);
  await pres.keyboard.press("-");
  await pres.keyboard.press("-");
  await pres.keyboard.press("-");
  await pres.waitForTimeout(700);
  expect(Math.abs((await w()) / w0 - 0.8)).toBeLessThan(0.03);
});

test("a label is placed again after the layout is flipped, and a group without one shows nothing", async ({ page }) => {
  await installSample(page, "user-signup");
  const m = meta("user-signup");
  m.groups[3].label = ""; // group 4 has no label
  delete m.groups[3].label;
  await writeOnDisk(page, "user-signup.json", JSON.stringify(m, null, 2));
  await page.getByRole("row", { name: /user-signup/ }).getByRole("button", { name: "Present" }).click();
  const pres = await openWindow(page);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1);
  const before = (await looking(pres, ".present .stack"))!.box;
  await page.getByLabel("Layout").selectOption("vertical");
  await expect.poll(async () => { const b = (await looking(pres, ".present .stack"))?.box; return b ? Math.round(b.left) : null; }).not.toBe(Math.round(before.left));
  expect((await looking(pres, ".present .stack"))!.problems).toEqual([]);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(0); // group 4: no label
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1);
});

test("a group may have no name: the list says Group N and the narration heading just says the step", async ({ page }) => {
  await newPresentation(page, "noname", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await makeGroup(page, ["n:C", "e:L_B_C_0"]);
  await renameGroup(page, 2, "");
  await expect(page.getByTestId("group-1")).toContainText("Group 2"); // the fallback
  await expect(page.getByLabel("Name of group 2")).toHaveAttribute("placeholder", "Group 2");
  await save(page);
  const saved = JSON.parse((await diskFiles(page))["noname.json"]);
  expect(saved.groups[1].name).toBe(""); // saved as empty; the fallback is only for display
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /noname/ }).getByRole("button", { name: "Present" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(page.getByTestId("narration")).toContainText("Step 2");
  await expect(page.getByTestId("steps")).toContainText("Group 2");
});

test("axe finds nothing with a label on the diagram and in the editor", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 3);
  await expect(page.getByTestId("group-label")).toHaveCount(1);
  await page.waitForTimeout(500);
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((x) => `${x.id}: ${x.help} -> ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});


// ---------------------------------------------------------------------------------------------------------------
// Switching the label off for the presentation, and placing it by hand
// ---------------------------------------------------------------------------------------------------------------

const labelBox = (page: Page, selector: string) => page.locator(`${selector} [data-testid="group-label"] text`).boundingBox();
const nodeBox = async (page: Page, key: string) => (await page.locator(`.diagram [data-dp-key="${key}"]`).first().boundingBox())!;

async function dragLabel(page: Page, dx: number, dy: number) {
  await page.getByTestId("group-label").scrollIntoViewIfNeeded(); // it may be off the visible part of a tall diagram
  const b = (await labelBox(page, ".diagram"))!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

test("Show in presentation: when off the label is hidden on the presentation window and the control screen, and dimmed in the editor", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 2);
  const show = page.getByRole("checkbox", { name: "Show in presentation" });
  await expect(show).toBeChecked();
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-dimmed", "false");

  await show.uncheck();
  await expect(page.getByTestId("group-label")).toHaveCount(1); // still there in the editor, so it can be placed
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-dimmed", "true");
  await expect(page.getByTestId("group-0").getByLabel("Has a label")).toHaveCount(1);
  await save(page);
  const saved = JSON.parse((await diskFiles(page))["request-flow.json"]);
  expect(saved.groups[1].showLabel).toBe(false);
  expect("showLabel" in saved.groups[0]).toBe(false); // on is the default and is not written

  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /request-flow/ }).getByRole("button", { name: "Present" }).click();
  const pres = await openWindow(page);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1); // group 1 still shows its label
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(0); // group 2 is switched off
  await expect(page.getByTestId("partial-view").getByTestId("group-label")).toHaveCount(0);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1); // and group 3 shows again
});

test("dragging the label in the editor places it by hand, and it stays where it was put", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 1);
  await expect(page.getByTestId("label-placement")).toHaveText("Placed automatically");
  await expect(page.getByRole("button", { name: "Reset to auto" })).toBeDisabled();
  const before = (await labelBox(page, ".diagram"))!;

  await dragLabel(page, -140, 60);
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  await expect(page.getByTestId("label-placement")).toHaveText("Placed by hand");
  const after = (await labelBox(page, ".diagram"))!;
  expect(Math.round(after.x - before.x)).toBe(-140);
  expect(Math.round(after.y - before.y)).toBe(60);
  await expect(page.getByRole("button", { name: "Reset to auto" })).toBeEnabled();
  await expect(page.getByText("unsaved changes")).toBeVisible();

  await selectGroup(page, 2); // another group, then back: it is where it was left
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "auto");
  await selectGroup(page, 1);
  const again = (await labelBox(page, ".diagram"))!;
  expect(Math.abs(again.x - after.x)).toBeLessThan(1.5);
  expect(Math.abs(again.y - after.y)).toBeLessThan(1.5);

  await save(page);
  const saved = JSON.parse((await diskFiles(page))["request-flow.json"]);
  expect(saved.groups[0].labelOffset).toEqual({ dx: expect.any(Number), dy: expect.any(Number) });
  expect("labelOffset" in saved.groups[1]).toBe(false);
  await page.reload();
  await selectGroup(page, 1);
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  const reloaded = (await labelBox(page, ".diagram"))!;
  expect(Math.abs(reloaded.x - after.x)).toBeLessThan(1.5);
});

test("Reset to auto goes back to automatic placement", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 3);
  const auto = (await labelBox(page, ".diagram"))!;
  await dragLabel(page, 90, -50);
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  await page.getByRole("button", { name: "Reset to auto" }).click();
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "auto");
  const back = (await labelBox(page, ".diagram"))!;
  expect(Math.abs(back.x - auto.x)).toBeLessThan(1.5);
  expect(Math.abs(back.y - auto.y)).toBeLessThan(1.5);
  await expect(page.getByText("unsaved changes")).toHaveCount(0); // back to exactly what is on disk, so nothing to save
  expect("labelOffset" in JSON.parse((await diskFiles(page))["request-flow.json"]).groups[2]).toBe(false);
});

test("the label can be moved with the arrow keys when it has focus", async ({ page }) => {
  await installSample(page, "user-signup");
  await page.goto("/#/setup/user-signup");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 2);
  const start = (await labelBox(page, ".diagram"))!;
  await page.getByRole("button", { name: /^Label “/ }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  const moved = (await labelBox(page, ".diagram"))!;
  const scale = (await page.locator(".diagram .diagram-host svg").boundingBox())!.width / (await page.locator(".diagram .diagram-host svg").evaluate((s) => (s as unknown as SVGSVGElement).viewBox.baseVal.width));
  expect(Math.abs((moved.x - start.x) / scale - 4)).toBeLessThan(0.6); // 4 diagram units right
  expect(Math.abs((moved.y - start.y) / scale - 24)).toBeLessThan(0.6); // 4 + 20 down
});

test("a hand-placed label is used exactly on the presentation window and the control screen, moving with its group", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 3);
  await dragLabel(page, 200, 0);
  await save(page);
  const offset = JSON.parse((await diskFiles(page))["request-flow.json"]).groups[2].labelOffset;
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("row", { name: /request-flow/ }).getByRole("button", { name: "Present" }).click();
  const pres = await openWindow(page, { width: 1300, height: 900 });
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  // The label's centre must be the centre of the group's nodes plus the saved offset, measured on the real screen and
  // converted to diagram units. Group 3 is D and F.
  const where = (p: Page, root: string) =>
    p.evaluate(({ root, keys }) => {
      const c = document.querySelector(root)!;
      const svg = c.querySelector<SVGSVGElement>(".static-diagram svg, .diagram-host svg")!;
      const r = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const scale = r.width / vb.width;
      const toUnits = (x: number, y: number) => [vb.x + (x - r.left) / scale, vb.y + (y - r.top) / scale];
      const boxes = keys.map((k) => c.querySelector(`[data-dp-key="${k}"]`)!.getBoundingClientRect());
      const [left, top] = toUnits(Math.min(...boxes.map((b) => b.left)), Math.min(...boxes.map((b) => b.top)));
      const [right, bottom] = toUnits(Math.max(...boxes.map((b) => b.right)), Math.max(...boxes.map((b) => b.bottom)));
      const g = c.querySelector('[data-testid="group-label"]')!;
      const lx = Number(g.getAttribute("data-x")) + Number(g.getAttribute("data-w")) / 2;
      const ly = Number(g.getAttribute("data-y")) + Number(g.getAttribute("data-h")) / 2;
      return { dx: lx - (left + right) / 2, dy: ly - (top + bottom) / 2 };
    }, { root, keys: ["n:D", "n:F"] });
  for (const [who, root, p] of [["presentation window", ".present .stack", pres], ["control screen", '[data-testid="partial-view"]', page]] as const) {
    const got = await where(p, root);
    expect(Math.abs(got.dx - offset.dx), `${who}: dx ${got.dx.toFixed(1)} vs saved ${offset.dx}`).toBeLessThan(2.5);
    expect(Math.abs(got.dy - offset.dy), `${who}: dy ${got.dy.toFixed(1)} vs saved ${offset.dy}`).toBeLessThan(2.5);
  }

  // flipping the layout keeps the label at the same offset from its group
  await page.getByLabel("Layout").selectOption("horizontal");
  await pres.waitForTimeout(900);
  await expect(pres.getByTestId("group-label")).toHaveAttribute("data-placement", "hand");
  const flipped = await where(pres, ".present .stack");
  expect(Math.abs(flipped.dx - offset.dx)).toBeLessThan(2.5);
  expect(Math.abs(flipped.dy - offset.dy)).toBeLessThan(2.5);
});

test("a hand-placed label that covers part of the diagram is allowed, with a warning in the editor", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 1);
  await expect(page.getByTestId("label-covers")).toHaveCount(0); // automatic placement never covers anything

  // drag it right onto node C
  const label = (await labelBox(page, ".diagram"))!;
  const c = await nodeBox(page, "n:C");
  await dragLabel(page, c.x + c.width / 2 - (label.x + label.width / 2), c.y + c.height / 2 - (label.y + label.height / 2));
  await expect(page.getByTestId("label-covers")).toContainText("covers part of the diagram");
  const there = (await labelBox(page, ".diagram"))!;
  expect(Math.abs(there.x + there.width / 2 - (c.x + c.width / 2))).toBeLessThan(2); // it went exactly where it was dropped
  expect(Math.abs(there.y + there.height / 2 - (c.y + c.height / 2))).toBeLessThan(2);

  await page.getByRole("button", { name: "Reset to auto" }).click(); // and the warning goes with the problem
  await expect(page.getByTestId("label-covers")).toHaveCount(0);
});

test("only the editor can move a label: on the presentation window and control screen it ignores the mouse", async ({ page }) => {
  await control(page, "request-flow");
  const pres = await openWindow(page);
  await page.getByRole("button", { name: "Next ▶" }).click();
  await expect(pres.getByTestId("group-label")).toHaveCount(1);
  const before = (await pres.getByTestId("group-label").locator("text").boundingBox())!;
  await pres.mouse.move(before.x + 5, before.y + 5);
  await pres.mouse.down();
  await pres.mouse.move(before.x + 100, before.y + 100, { steps: 5 }); // this pans the page instead
  await pres.mouse.up();
  await expect(pres.getByTestId("group-label")).toHaveAttribute("data-placement", "auto");
  await expect(pres.getByTestId("group-label-layer")).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByTestId("partial-view").getByTestId("group-label-layer")).toHaveAttribute("aria-hidden", "true");
  expect(await pres.getByTestId("group-label").locator("rect").count()).toBe(0); // no box, not even an invisible one
});

test("selecting a group in the editor brings its label into view when it is off the visible part of the diagram", async ({ page }) => {
  await installSample(page, "request-flow");
  await page.goto("/#/setup/request-flow");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 8); // "Done", at the bottom of a tall diagram
  await expect.poll(async () => {
    const l = (await labelBox(page, ".diagram"))!;
    const d = (await page.locator(".diagram").boundingBox())!;
    return l.y >= d.y - 1 && l.y + l.height <= d.y + d.height + 1;
  }).toBe(true);
});

test("Show in presentation and Reset to auto appear only for a group that has a label", async ({ page }) => {
  await newPresentation(page, "opts", "flowchart LR\n  A --> B");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await expect(page.getByRole("checkbox", { name: "Show in presentation" })).toHaveCount(0);
  await page.getByLabel("Label of group 1").fill("Hello");
  await expect(page.getByRole("checkbox", { name: "Show in presentation" })).toBeVisible();
  await expect(page.getByTestId("label-placement")).toHaveText("Placed automatically");
  await page.getByLabel("Label of group 1").fill("");
  await expect(page.getByRole("checkbox", { name: "Show in presentation" })).toHaveCount(0);
});
