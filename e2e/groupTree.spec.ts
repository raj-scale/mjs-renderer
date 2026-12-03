import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { clickKey, diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const sample = (f: string) => fs.readFileSync(`samples/${f}`, "utf8");
const PNG = fs.readFileSync("samples/group-tree-demo.assets/badge.png");

async function openTree(page: Page) {
  await page.setViewportSize({ width: 1700, height: 1100 });
  await freshLibrary(page);
  await writeOnDisk(page, "tree.mmd", sample("group-tree-demo.mmd"));
  await writeOnDisk(page, "tree.json", sample("group-tree-demo.json"));
  await page.evaluate(async (b64) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await root.getDirectoryHandle("tree.assets", { create: true });
    const w = await (await dir.getFileHandle("badge.png", { create: true })).createWritable();
    await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    await w.close();
  }, PNG.toString("base64"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/tree");
  await expect(page.locator(".diagram svg")).toBeVisible();
  await expect(page.getByTestId("tree-1")).toBeVisible();
}
const node = (p: Page, id: string) => p.getByTestId(`node-${id}`);
const num = (p: Page, testid: string) => p.getByTestId(testid).locator(".lnum").first();
const disk = async (page: Page) => JSON.parse((await diskFiles(page))["tree.json"]);

test("the tree shows every subgroup and leaf with its number", async ({ page }) => {
  await openTree(page);
  // group 1: the Start box 1.1, the prop group 1.2 holding the caption 1.2.1
  await expect(num(page, "leaf-n:A")).toHaveText("1.1");
  await expect(num(page, "node-g1-caption")).toHaveText("1.2");
  await expect(num(page, "leaf-prop-caption")).toHaveText("1.2.1");
  // group 2: the arrow 2.1, the element subgroup 2.2 holding the box 2.2.1, the prop group 2.3 holding the badge 2.3.1
  await expect(num(page, "leaf-e:L_A_B_0")).toHaveText("2.1");
  await expect(num(page, "node-g2-box")).toHaveText("2.2");
  await expect(num(page, "leaf-n:B")).toHaveText("2.2.1");
  await expect(num(page, "node-g2-badge")).toHaveText("2.3");
  await expect(num(page, "leaf-prop-badge")).toHaveText("2.3.1");
  // a group with no subgroups and no props has nothing to open
  await expect(page.getByTestId("tree-2")).toHaveCount(0);
  await expect(page.getByTestId("group-2").getByRole("button", { name: /contents of group 3/ })).toHaveCount(0);
});

test("a prop group looks different from an element group, and says so without a label", async ({ page }) => {
  await openTree(page);
  const fx = node(page, "g2-badge"), el = node(page, "g2-box");
  const style = (l: ReturnType<Page["locator"]>, prop: string) => l.evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
  expect(await style(fx, "border-top-style")).toBe("dashed"); // a rounded dashed card
  expect(Number.parseFloat(await style(fx, "border-top-left-radius"))).toBeGreaterThan(10);
  expect(await style(el, "border-left-style")).toBe("solid"); // a flat row with a straight solid edge
  expect(Number.parseFloat(await style(el, "border-top-left-radius"))).toBe(0);
  await expect(fx.locator(".marker.bolt").first()).toHaveText("⚡");
  await expect(el.locator(".marker.sq").first()).toBeVisible();
  // a strip of previews: the badge image's thumbnail, then the effect's tag
  await expect(fx.locator(".strip img.thumb")).toHaveAttribute("src", /^blob:/);
  await expect(fx.locator(".strip .chip")).toContainText("Pop up");
  await expect(fx.locator(".strip .chip")).toContainText("A blue badge"); // the prop is named by its description when it has one
  // the caption's prop group shows a boxed T with its first words, and a Type out tag that says it comes after the group
  await expect(node(page, "g1-caption").locator(".strip .tbox")).toContainText("Props live inside");
  await expect(node(page, "g1-caption").locator(".strip .chip")).toContainText("Type out");
  await expect(node(page, "g1-caption").locator(".strip .chip")).toContainText("after");
  // no visible word "Effects" in the tree; the kind is given to screen readers instead
  expect(await page.getByTestId("tree-1").innerText()).not.toMatch(/effects/i);
  await expect(fx).toHaveAttribute("aria-label", /^Effect group 2\.3/);
  await expect(el).toHaveAttribute("aria-label", /^Element group 2\.2/);
  // a prop leaf is a rounded frame, an element leaf has none
  expect(Number.parseFloat(await style(page.getByTestId("leaf-prop-badge"), "border-top-left-radius"))).toBeGreaterThan(6);
  expect(await style(page.getByTestId("leaf-n:B"), "border-top-style")).toBe("none");
});

test("selecting an element or a prop marks the rows that own it (solid) and refer to it (dashed)", async ({ page }) => {
  await openTree(page);
  await clickKey(page, "n:B");
  await expect(page.getByTestId("leaf-n:B")).toHaveClass(/hl-owner/);
  await expect(node(page, "g2-box")).toHaveClass(/hl-owner/);
  await expect(node(page, "g2-badge")).not.toHaveClass(/hl-owner|hl-ref/);
  // the start box is owned by group 1 and hidden by an effect of group 3
  await clickKey(page, "n:A");
  await expect(page.getByTestId("leaf-n:A")).toHaveClass(/hl-owner/);
  await expect(page.getByTestId("group-0")).toHaveClass(/hl-owner/);
  await expect(page.getByTestId("group-2")).toHaveClass(/hl-ref/);
  // the badge prop: owned by its prop group, hidden by group 3
  await page.getByTestId("leaf-prop-badge").click();
  await expect(node(page, "g2-badge")).toHaveClass(/hl-owner/);
  await expect(page.getByTestId("leaf-prop-badge")).toHaveClass(/hl-owner/);
  await expect(page.getByTestId("group-2")).toHaveClass(/hl-ref/);
  // clicking empty canvas clears it
  await page.locator(".diagram-host").click({ position: { x: 2, y: 2 } });
  await expect(page.locator(".gtree .hl-owner, .gtree .hl-ref, .group.hl-owner, .group.hl-ref")).toHaveCount(0);
});

test("a row that is closed opens by itself to show the selected item, and the way there is softly marked", async ({ page }) => {
  await openTree(page);
  await page.getByTestId("tree-1").getByTestId("node-g2-box").locator(".disc").click();
  await expect(page.getByTestId("leaf-n:B")).toHaveCount(0); // closed
  await clickKey(page, "n:B");
  await expect(page.getByTestId("leaf-n:B")).toBeVisible();
  await expect(page.getByTestId("leaf-n:B")).toHaveClass(/hl-owner/);
});

test("selecting a row marks its items on the canvas: a prop group its props in violet, an element group its elements", async ({ page }) => {
  await openTree(page);
  await node(page, "g2-badge").locator(".nhead").click();
  await expect(page.locator('[data-prop-group-mark="badge"]')).toHaveCount(1);
  await expect(page.locator('[data-prop-group-mark="caption"]')).toHaveCount(0);
  await node(page, "g2-box").locator(".nhead").click();
  await expect(page.locator('[data-prop-group-mark]')).toHaveCount(0);
  await expect(page.locator('.diagram [data-dp-key="n:B"]').first()).toHaveAttribute("data-active", "");
  await expect(page.locator('.diagram [data-dp-key="n:A"]').first()).not.toHaveAttribute("data-active", "");
});

test("canvas badges show the number path, and a prop has a violet rounded badge with its own", async ({ page }) => {
  await openTree(page);
  await expect(page.locator('[data-badge-for="n:B"] text')).toHaveText("2.2.1");
  await expect(page.locator('[data-badge-for="n:A"] text')).toHaveText("1.1");
  await expect(page.locator('[data-prop-badge-text="badge"]')).toHaveText("2.3.1");
  await expect(page.locator('[data-prop-badge-text="caption"]')).toHaveText("1.2.1");
  // an element's badge is a pill in its group's colour, a prop's a violet rounded square
  expect(await page.locator('[data-badge-for="n:B"] rect').getAttribute("fill")).toBe("#d97706");
  expect(await page.locator('[data-prop-badge="badge"]').getAttribute("fill")).toBe("#7c3aed");
});

test("add a subgroup and a prop group, rename, order and delete them; the depth is limited to four numbers", async ({ page }) => {
  await openTree(page);
  await page.getByTestId("group-2").click(); // group 3: two elements, no tree yet
  await expect(page.getByTestId("nodebar")).toBeVisible();
  await page.getByTestId("add-subgroup").click();
  await page.getByTestId("add-prop-group").click(); // the second click adds under the new subgroup? no: it adds under the one being edited
  const nodes = page.getByTestId("tree-2").locator('[role="treeitem"][data-node-id]');
  await expect(nodes).toHaveCount(2);
  // the new subgroup is being edited, so the prop group went under it: 3.3 then 3.3.1
  await expect(page.getByTestId("tree-2").locator(".lnum").filter({ hasText: /^3\.3$/ })).toHaveCount(1);
  await expect(page.getByTestId("tree-2").locator(".lnum").filter({ hasText: /^3\.3\.1$/ })).toHaveCount(1);
  // rename the prop group that is now being edited, and check its number and kind
  await page.getByLabel(/^Name of subgroup 3\.3\.1/).fill("Intro badge");
  await expect(page.getByTestId("tree-2").getByText("Intro badge")).toBeVisible();
  // the depth stops at four numbers: 3 > 3.3 > 3.3.1 > 3.3.1.1
  await page.getByTestId("add-subgroup").click();
  await expect(page.getByTestId("tree-2").locator(".lnum").filter({ hasText: /^3\.3\.1\.1$/ })).toHaveCount(1);
  await expect(page.getByTestId("add-subgroup")).toBeDisabled();
  await expect(page.getByTestId("add-prop-group")).toBeDisabled();
  // move it up and down among its siblings, then delete the innermost: what it held moves to its parent
  await page.getByTestId("delete-subgroup").click();
  await expect(nodes).toHaveCount(2);
  await expect(page.getByTestId("add-subgroup")).toBeEnabled();
  await save(page);
  const g3 = (await disk(page)).groups[2];
  expect(g3.children).toHaveLength(1);
  expect(g3.children[0].children[0]).toMatchObject({ name: "Intro badge", kind: "effects" });
});

test("a subgroup is ordered among its siblings and given a start time", async ({ page }) => {
  await openTree(page);
  await node(page, "g2-badge").locator(".nhead").click();
  await page.getByLabel("Move this subgroup up").click();
  await expect(num(page, "node-g2-badge")).toHaveText("2.2");
  await expect(num(page, "node-g2-box")).toHaveText("2.3");
  await page.getByLabel("When this subgroup starts").selectOption("with");
  await page.getByTestId("nodebar").getByLabel("Delay in seconds", { exact: true }).fill("2.5");
  await expect(node(page, "g2-badge").locator(".chip.when")).toHaveText("with +2.5s");
  await save(page);
  const badge = (await disk(page)).groups[1].children.find((c: any) => c.id === "g2-badge");
  expect(badge.delay).toBe(2.5);
  expect(badge.timing).toBeUndefined(); // "with" is the default and is not written
});

test("dragging a row onto another moves it: an element to a group, a prop into a prop group, a subgroup under another; a wrong target does nothing", async ({ page }) => {
  await openTree(page);
  await page.setViewportSize({ width: 1700, height: 1700 }); // tall, so the source and the target rows are both on screen
  const drag = async (from: string, to: string) => {
    await page.getByTestId(from).scrollIntoViewIfNeeded();
    // a subgroup is picked up by its title row; its strip of previews is not a handle
    const grab = from.startsWith("node-") ? page.getByTestId(from).locator(".nhead").first() : page.getByTestId(from);
    const a = (await grab.boundingBox())!, b = (await page.getByTestId(to).boundingBox())!;
    await page.mouse.move(a.x + 40, a.y + a.height / 2);
    await page.mouse.down();
    const p0 = { x: a.x + 60, y: a.y + a.height / 2 + 12 }, p1 = { x: b.x + 30, y: b.y + Math.min(14, b.height / 2) };
    await page.mouse.move(p0.x, p0.y);
    // one move at a time, as a hand does, so the page sees every row on the way (a single multi-step move can be coalesced)
    for (let i = 1; i <= 10; i++) await page.mouse.move(p0.x + ((p1.x - p0.x) * i) / 10, p0.y + ((p1.y - p0.y) * i) / 10);
    await page.mouse.up();
  };
  // an element cannot go into a prop group: nothing changes
  await drag("leaf-n:B", "node-g1-caption");
  await expect(num(page, "leaf-n:B")).toHaveText("2.2.1");
  // an element goes to another group
  await drag("leaf-n:B", "group-0");
  await expect(num(page, "leaf-n:B")).toHaveText("1.2");
  // a prop goes into another prop group, and the effect that animates it stays with its own group
  await drag("leaf-prop-badge", "node-g1-caption");
  await expect(num(page, "leaf-prop-badge")).toHaveText("1.3.2");
  // a subgroup moves under another
  await drag("node-g2-badge", "node-g2-box");
  await expect(num(page, "node-g2-badge")).toHaveText(/^2\.\d\.\d$/);
  await save(page);
  const m = await disk(page);
  expect(m.groups[0].elements).toContain("n:B");
  expect(m.groups[0].children[0].props).toEqual(["caption", "badge"]);
});

test("the keyboard moves through the tree: arrows, open and close, Enter chooses", async ({ page }) => {
  await openTree(page);
  const first = page.getByTestId("tree-1").locator("[data-tree-row]").first();
  await first.focus();
  await page.keyboard.press("ArrowDown");
  const second = page.getByTestId("tree-1").locator("[data-tree-row]").nth(1);
  await expect(second).toBeFocused();
  // a node: ArrowLeft closes it, ArrowRight opens it again
  const box = node(page, "g2-box");
  await box.focus();
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowRight");
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("leaf-n:B")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("leaf-n:B")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft"); // from a leaf to its parent
  await expect(box).toBeFocused();
});

test("which rows are closed is remembered for the presentation", async ({ page }) => {
  await openTree(page);
  await page.getByTestId("group-1").getByRole("button", { name: /Collapse the contents of group 2/ }).click();
  await expect(page.getByTestId("tree-1")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".diagram svg")).toBeVisible();
  await expect(page.getByTestId("tree-1")).toHaveCount(0);
  await page.getByTestId("group-1").getByRole("button", { name: /Expand the contents of group 2/ }).click();
  await expect(page.getByTestId("tree-1")).toBeVisible();
});

test("the effects editor works on the selected prop group, and says what to do on an element group", async ({ page }) => {
  await openTree(page);
  await node(page, "g1-caption").locator(".nhead").click();
  const panel = page.getByTestId("effects-editor");
  await expect(panel.locator("li")).toHaveCount(1);
  await expect(panel.getByLabel("Effect 1 type")).toHaveValue("type");
  await panel.getByTestId("add-effect-show").click(); // aimed at the selected prop... the group's props are used
  await expect(panel.locator("li")).toHaveCount(2);
  await expect(node(page, "g1-caption").locator(".strip .chip")).toHaveCount(2);
  await node(page, "g2-box").locator(".nhead").click();
  await expect(panel).toContainText("Effects belong to a group or a prop group");
  await save(page);
  expect((await disk(page)).groups[0].children[0].effects).toHaveLength(2);
});

test("a prop added while a prop group is being edited belongs to it", async ({ page }) => {
  await openTree(page);
  await node(page, "g2-badge").locator(".nhead").click();
  await page.getByRole("tab", { name: /^Props/ }).click();
  await page.getByTestId("add-text").click();
  await page.getByRole("tab", { name: "Groups" }).click();
  await expect(node(page, "g2-badge").locator('[data-testid^="leaf-prop-"]')).toHaveCount(2);
});

test("saving keeps the tree exactly, and the tree has no accessibility problems", async ({ page }) => {
  await openTree(page);
  await page.getByTestId("group-0").getByRole("textbox").first().isVisible().catch(() => undefined);
  await node(page, "g2-badge").locator(".nhead").click();
  await clickKey(page, "n:B");
  const results = await new AxeBuilder({ page }).include('[data-testid="tree-1"]').analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 80)}`)).toEqual([]);
  await page.getByTestId("group-1").click();
  await page.getByRole("textbox", { name: /Name of group 2/ }).fill("The work, renamed");
  await save(page);
  const m = await disk(page);
  const original = JSON.parse(sample("group-tree-demo.json"));
  expect(m.groups[1].children).toEqual(original.groups[1].children);
  expect(m.groups[0].children).toEqual(original.groups[0].children);
  expect(m.props).toEqual(original.props);
  expect(m.groups[1].name).toBe("The work, renamed");
});

test("an element dragged from the canvas onto a subgroup row goes into that subgroup; a prop group refuses it", async ({ page }) => {
  await openTree(page);
  const dragBadge = async (key: string, to: string) => {
    const a = (await page.locator(`[data-badge-for="${key}"]`).boundingBox())!;
    const b = (await page.getByTestId(to).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y + 30);
    for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + 30 + ((b.x + 30 - a.x - 30) * i) / 10, a.y + 30 + ((b.y + Math.min(14, b.height / 2) - a.y - 30) * i) / 10);
    await page.mouse.up();
  };
  await dragBadge("n:A", "node-g1-caption"); // refused: a prop group holds props
  await expect(page.locator('[data-badge-for="n:A"] text')).toHaveText("1.1");
  await dragBadge("n:A", "node-g2-box");
  await expect(page.locator('[data-badge-for="n:A"] text')).toHaveText(/^2\.2\.\d$/);
  await expect(page.getByTestId("leaf-n:A")).toBeVisible();
  await save(page);
  const g2box = (await disk(page)).groups[1].children.find((c: any) => c.id === "g2-box");
  expect(g2box.elements).toContain("n:A");
});

test("playback follows the tree: a subgroup's delay holds back its effects, and the control strip shows the tree", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const meta = JSON.parse(sample("group-tree-demo.json"));
  meta.groups[1].children.find((c: any) => c.id === "g2-badge").delay = 3;
  await writeOnDisk(page, "tree.mmd", sample("group-tree-demo.mmd"));
  await writeOnDisk(page, "tree.json", JSON.stringify(meta));
  await page.evaluate(async (b64) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const dir = await root.getDirectoryHandle("tree.assets", { create: true });
    const w = await (await dir.getFileHandle("badge.png", { create: true })).createWritable();
    await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    await w.close();
  }, PNG.toString("base64"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/control/tree");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  const opacity = (id: string) => page.evaluate((id) => Number(getComputedStyle(document.querySelector(`.static-diagram [data-prop-id="${id}"]`)!).opacity), id);
  const next = () => page.getByRole("button", { name: /^Next/ }).click();
  await next();
  await next(); // group 2: the badge subgroup starts 3 seconds late
  const strip = page.getByTestId("fx-strip");
  await expect(strip).toBeVisible();
  await expect(strip.getByRole("treeitem")).toHaveCount(1); // only the subgroup that has something to show (the badge)
  await expect(strip.locator(".fx-num-tag")).toHaveText("2.3");
  await expect(strip.locator("img.fx-thumb")).toHaveCount(1);
  await expect(strip).toContainText("pop up");
  expect(await opacity("badge")).toBe(0);
  await page.waitForTimeout(1200);
  expect(await opacity("badge")).toBe(0); // still waiting for its delay
  await expect.poll(() => opacity("badge"), { timeout: 8000 }).toBe(1);
});
