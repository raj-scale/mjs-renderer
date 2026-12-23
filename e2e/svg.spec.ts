import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { clickKey, diskFiles, freshLibrary, save, writeOnDisk } from "./helpers";

const svg = (name: string) => fs.readFileSync(`samples/svg/${name}`, "utf8");

/** Opens the New presentation dialog on the SVG tab. */
async function openSvgDialog(page: Page) {
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByTestId("new-kind-svg").check();
}

test("import an SVG file, group it, mark the title always visible, save: the files on disk are right", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await openSvgDialog(page);
  await page.getByTestId("svg-file").setInputFiles("samples/svg/layered-architecture.svg");
  await expect(page.getByLabel("Presentation name")).toHaveValue("layered-architecture"); // taken from the file name
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/#\/setup\/layered-architecture/);

  await expect(page.locator(".diagram svg")).toBeVisible();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("16 ungrouped");
  await expect(page.getByRole("button", { name: "Show Mermaid source" })).toHaveCount(0); // no Mermaid text to edit
  await expect(page.getByRole("button", { name: "Show JSON" })).toBeVisible();

  // the background is left alone and is not an element
  await expect(page.locator('.diagram [data-dp-key="g:background"]')).toHaveCount(0);
  expect(await page.locator(".diagram [data-dp-key]").evaluateAll((els) => new Set(els.map((e) => (e as SVGElement).dataset.dpKey)).size)).toBe(16);

  await clickKey(page, "g:title");
  await page.getByRole("button", { name: /Add selection to Group 0 \(1\)/ }).click();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("15 ungrouped");
  await expect(page.getByTestId("base-item")).toHaveText(/Three-tier web application/);

  await clickKey(page, "g:cloud");
  await page.getByRole("button", { name: /Create group from selection \(1\)/ }).click();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("14 ungrouped");

  await save(page);
  const files = await diskFiles(page);
  expect(files["layered-architecture.svg"]).toBe(svg("layered-architecture.svg")); // pasted text is stored as it came
  const meta = JSON.parse(files["layered-architecture.json"]);
  expect(meta).toMatchObject({ source: "svg", diagramType: "svg", base: ["g:title"] });
  expect(meta.groups).toHaveLength(1);
  expect(meta.groups[0].elements).toEqual(["g:cloud"]);
  expect(files["layered-architecture.mmd"]).toBeUndefined();

  await page.goto("/#/library");
  await expect(page.getByRole("row", { name: /layered-architecture/ })).toContainText("SVG");
});

test("a marquee selects the units fully inside it, including a unit made of several shapes", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "layers.svg", svg("layered-architecture.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/layers");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("16 ungrouped");

  // The drag must start on empty space, so it starts in the margin left of the dashed cloud container (itself a unit).
  const box = async (key: string) => (await page.locator(`.diagram [data-dp-key="${key}"]`).first().boundingBox())!;
  const cloud = await box("g:cloud"), band = await box("g:layer-presentation");
  const x0 = cloud.x - 8, y0 = band.y - 6, x1 = band.x + band.width + 6, y1 = band.y + band.height + 6;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.mouse.up();
  // the band (its rect and label are one unit), the browser box and the mobile box; the arrows leave the band, the cloud is bigger
  await expect(page.getByRole("button", { name: "Create group from selection (3)" })).toBeEnabled();
});

test("the shipped SVG samples play: the base shows at step 0 and each step adds its group", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  for (const n of ["layered-architecture", "steps-convention", "flat-no-ids"]) {
    await writeOnDisk(page, `${n}.svg`, svg(`${n}.svg`));
    await writeOnDisk(page, `${n}.json`, fs.readFileSync(`samples/svg/${n}.json`, "utf8"));
  }
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  for (const n of ["layered-architecture", "steps-convention", "flat-no-ids"]) await expect(page.getByRole("row", { name: new RegExp(n) })).toContainText("SVG");

  const meta = JSON.parse(fs.readFileSync("samples/svg/layered-architecture.json", "utf8"));
  await page.goto("/#/control/layered-architecture");
  await expect(page.getByTestId("blocked")).toHaveCount(0); // every unit is in a group or the base
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  // only the audience view: the full diagram on this screen always shows everything
  const shown = () =>
    page.getByTestId("partial-view").evaluate((root) => {
      const keys = new Set<string>();
      root.querySelectorAll<SVGElement>("[data-dp-key]").forEach((el) => {
        if (getComputedStyle(el).opacity === "1") keys.add(el.dataset.dpKey!);
      });
      return [...keys].sort();
    });
  await expect.poll(shown).toEqual(meta.base); // the reveal is animated, so wait for the fade

  const seen = new Set<string>(meta.base);
  for (const [i, g] of meta.groups.entries()) {
    await page.getByRole("button", { name: "Next ▶" }).click();
    await expect(page.getByTestId("step-label")).toHaveText(`Step ${i + 1} of ${meta.groups.length}`);
    g.elements.forEach((k: string) => seen.add(k));
    await expect.poll(shown).toEqual([...seen].sort());
  }
  expect(seen.size).toBe(16);
});

test("hostile.svg is neutralised: nothing runs, nothing is fetched, the harmless shapes stay, and the author is told", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  const dialogs: string[] = [];
  page.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
  await freshLibrary(page);
  await openSvgDialog(page);
  await page.getByTestId("svg-text").fill(svg("hostile.svg"));
  await expect(page.getByTestId("svg-error")).toHaveCount(0); // importable once cleaned
  await page.getByLabel("Presentation name").fill("hostile");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.locator(".diagram svg")).toBeVisible();

  await expect(page.getByTestId("import-notes")).toContainText("outside files");
  await expect(page.getByTestId("import-notes")).toContainText("foreignObject");
  await expect(page.locator('.diagram [data-dp-key="g:ok-box"]')).toHaveCount(1);
  await expect(page.locator('.diagram [data-dp-key="g:ok-text"]')).toHaveCount(1);
  await expect(page.locator(".diagram script, .diagram foreignObject, .diagram animate, .diagram set")).toHaveCount(0);

  // click the shapes the unsafe handlers were attached to
  await clickKey(page, "g:ok-box");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __dpPwned?: string }).__dpPwned)).toBeUndefined();
  expect(requested.filter((u) => u.includes("example.invalid"))).toEqual([]);
  expect(dialogs).toEqual([]);

  // the file's own CSS (rect { fill: red }) must stay inside the diagram: the page's buttons are not red
  const fills = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => getComputedStyle(b).backgroundColor));
  expect(fills.length).toBeGreaterThan(0);
  expect(fills).not.toContain("rgb(255, 0, 0)");
});

test("text that is not an SVG is rejected in the dialog, before anything is written", async ({ page }) => {
  await freshLibrary(page);
  await openSvgDialog(page);
  await page.getByLabel("Presentation name").fill("broken");
  await page.getByTestId("svg-text").fill("<svg><rect/>");
  await expect(page.getByTestId("svg-error")).toContainText("not a valid SVG");
  await expect(page.getByRole("button", { name: "Create" })).toBeDisabled();
  await page.getByTestId("svg-text").fill(svg("steps-convention.svg"));
  await expect(page.getByTestId("svg-error")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create" })).toBeEnabled();
  expect(Object.keys(await diskFiles(page))).toEqual([]);
});

test("a .mmd and an .svg with the same name are reported, and neither can be opened", async ({ page }) => {
  await freshLibrary(page);
  await writeOnDisk(page, "twin.mmd", "flowchart TD\n A --> B");
  await writeOnDisk(page, "twin.svg", svg("steps-convention.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const row = page.getByRole("row", { name: /twin/ });
  await expect(row).toContainText("Both twin.mmd and twin.svg exist");
  await expect(row.getByRole("button", { name: "Edit" })).toBeDisabled();
});

test("Mermaid presentations are unaffected: the source panel is still there and no source field is written", async ({ page }) => {
  await freshLibrary(page);
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByLabel("Presentation name").fill("flow");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: "Show Mermaid source" })).toBeVisible();
  await expect(page.getByTestId("select-inside")).toHaveCount(0); // the SVG shortcuts are not offered
  await expect(page.getByRole("row")).toHaveCount(0);
  expect((await diskFiles(page))["flow.json"]).not.toContain('"source"');
});

/** Writes the three SVG samples (with their groups) into the library. */
async function seedSamples(page: Page) {
  for (const n of ["layered-architecture", "steps-convention", "flat-no-ids"]) {
    await writeOnDisk(page, `${n}.svg`, svg(`${n}.svg`));
    await writeOnDisk(page, `${n}.json`, fs.readFileSync(`samples/svg/${n}.json`, "utf8"));
  }
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

test("an SVG arrow can be animated from the element menu, with dots and then dashes, and stopped", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedSamples(page);
  await page.goto("/#/control/layered-architecture");
  const view = page.getByTestId("partial-view");
  await expect(view.locator("svg")).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Next ▶" }).click(); // step 5 reveals the gateway to orders arrow
  const key = "g:a-gateway-orders";
  await expect.poll(() => view.locator(`[data-dp-key="${key}"]`).evaluate((e) => getComputedStyle(e).opacity)).toBe("1");

  await view.locator(`[data-dp-key="${key}"]`).first().click({ force: true });
  await page.getByRole("menuitem", { name: "Animate ▸" }).click();
  await page.getByRole("menuitem", { name: "Dots" }).click();
  await expect(view.locator(".static-diagram .dp-flow-dots")).toHaveCount(1);
  // the copy must not draw the arrowhead the group gives its paths
  expect(await view.locator(".dp-flow-dots").getAttribute("marker-end")).toBe("none");
  await expect(page.getByTestId("flow-list")).toContainText("gateway orders");

  await view.locator(`[data-dp-key="${key}"]`).first().click({ force: true });
  await page.getByRole("menuitem", { name: "Animate ▸" }).click();
  await page.getByRole("menuitem", { name: "Dashed" }).click();
  await expect(view.locator(".dp-flow-dots")).toHaveCount(0);
  await expect(view.locator(`[data-dp-key="${key}"][data-flow="dashed"]`)).toHaveCount(1);

  await view.locator(`[data-dp-key="${key}"]`).first().click({ force: true });
  await page.getByRole("menuitem", { name: "Stop animation" }).click();
  await expect(view.locator("[data-flow]")).toHaveCount(0);

  // a box is not an arrow
  await view.locator('[data-dp-key="g:api-gateway"]').first().click({ force: true });
  await expect(page.getByRole("menuitem", { name: "Highlight" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Animate ▸" })).toHaveCount(0);
});

test("Arrow animation animates the newest group's connectors, including ones drawn as a line and a polyline", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedSamples(page);
  await page.goto("/#/control/flat-no-ids");
  const view = page.getByTestId("partial-view");
  await expect(view.locator("svg")).toBeVisible();
  await page.getByLabel("Arrow animation").check();
  await page.getByRole("button", { name: "Next ▶" }).click();
  await page.getByRole("button", { name: "Next ▶" }).click(); // step 2: the arrow from client to server (a line and a polyline head)
  await expect(view.locator('line[data-flow="dashed"]')).toHaveCount(1);
  await expect(view.locator('polyline[data-flow="dashed"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Next ▶" }).click(); // step 3 moves the animation on
  await expect(view.locator("[data-flow]")).toHaveCount(2);
  await expect(view.locator('line[data-dp-key="p:8"]')).not.toHaveAttribute("data-flow", "dashed");
});

test("in an Excalidraw export only the two arrows are arrows: transparent boxes are outlines, not arrows", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "ex.svg", svg("excalidraw-plain.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/ex");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("14 ungrouped");
  // two arrows; the boxes with no fill (Client, DB, the two cache boxes) are outlines, not arrows
  await expect(page.locator('.diagram [data-dp-key][aria-label^="Edge"]')).toHaveCount(2);
});

test("selected SVG elements get a solid blue outline, over the ungrouped marker and a group's color, and lose it when deselected", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedSamples(page);
  await page.goto("/#/setup/layered-architecture");
  await expect(page.locator(".diagram svg")).toBeVisible();
  const outline = (key: string) =>
    page.locator(`.diagram [data-dp-key="${key}"]`).evaluateAll((els) =>
      els.filter((e) => ["rect", "path", "ellipse", "line", "polyline"].includes(e.tagName)).map((e) => {
        const c = getComputedStyle(e);
        return { stroke: c.stroke, dash: c.strokeDasharray };
      }),
    );
  const BLUE = "rgb(37, 99, 235)";

  // an element of a group: its group's colour until it is selected
  await page.getByTestId("group-0").click(); // "The cloud region"
  await page.getByLabel("Show full diagram").check();
  expect((await outline("g:browser"))[0].stroke).not.toBe(BLUE);

  await clickKey(page, "g:browser");
  expect((await outline("g:browser")).every((o) => o.stroke === BLUE && o.dash === "none")).toBe(true);
  await clickKey(page, "g:a-gateway-orders", true); // an arrow
  expect((await outline("g:a-gateway-orders")).every((o) => o.stroke === BLUE)).toBe(true);
  expect((await outline("g:browser")).every((o) => o.stroke === BLUE)).toBe(true); // both stay selected

  await page.locator(".diagram-host").click({ position: { x: 5, y: 5 } }); // empty space deselects
  expect((await outline("g:browser"))[0].stroke).not.toBe(BLUE);
  expect((await outline("g:a-gateway-orders"))[0].stroke).not.toBe(BLUE);
});

test("a clipped, id-less SVG (Cairo style): the gradient background is not an element, and a selected shape shows a box that the clip cannot hide", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "clipped.svg", svg("clipped-shapes.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/clipped");
  await expect(page.locator(".diagram svg")).toBeVisible();
  // three shapes; the full-canvas gradient path is the background and is left alone
  await expect(page.getByTestId("ungrouped-count")).toHaveText("3 ungrouped");
  await expect(page.locator(".diagram [data-dp-key]")).toHaveCount(3);

  const shape = page.locator(".diagram [data-dp-key]").first();
  await shape.click();
  const overlay = page.locator("[data-selection-for]");
  await expect(overlay).toHaveCount(1);
  // Where the box is, as fractions of the diagram: the first shape's clip is x 120 to 320, y 100 to 220 of 800 by 400 units,
  // although its own geometry is 360 by 260 (a shadow or gradient cropped to a pill). The box follows what shows.
  const where = () =>
    overlay.evaluate((o) => {
      const r = o.getBoundingClientRect(), s = o.ownerSVGElement!.getBoundingClientRect();
      return { w: r.width / s.width, h: r.height / s.height, cx: (r.x + r.width / 2 - s.x) / s.width, cy: (r.y + r.height / 2 - s.y) / s.height };
    });
  const expectBox = async () => {
    const b = await where();
    expect(b.w).toBeGreaterThan(0.24); expect(b.w).toBeLessThan(0.3); // 200 of 800, plus padding (unclipped it would be 0.45)
    expect(b.h).toBeGreaterThan(0.29); expect(b.h).toBeLessThan(0.36); // 120 of 400, plus padding
    expect(Math.abs(b.cx - 0.275)).toBeLessThan(0.01);
    expect(Math.abs(b.cy - 0.4)).toBeLessThan(0.015);
  };
  await expectBox();

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByTestId("diagram-zoom-level")).not.toHaveText("100%");
  await expectBox(); // still on the shape after zooming

  await page.locator(".diagram [data-dp-key]").nth(1).click({ modifiers: ["Shift"] });
  await expect(overlay).toHaveCount(2);
  await page.locator(".diagram-host").click({ position: { x: 2, y: 2 } });
  await expect(overlay).toHaveCount(0);
});

test("selection boxes are not drawn for elements that a step preview has not revealed", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedSamples(page);
  await page.goto("/#/setup/steps-convention");
  await expect(page.locator(".diagram svg")).toBeVisible();
  await page.getByTestId("group-0").click(); // step 2 of 3 is shown
  await page.getByTestId("group-0").click(); // step 1: only the first step group is revealed
  await clickKey(page, "g:step-3", true); // shift-click selects without moving the preview, and the element is not revealed yet
  await expect(page.locator('[data-selection-for="g:step-3"]')).toHaveCount(0);
  await page.getByLabel("Show full diagram").check();
  await expect(page.locator('[data-selection-for="g:step-3"]')).toHaveCount(1);
});

test("ungrouped SVG elements get an amber box that can be switched off, and Select picks them all", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "clipped.svg", svg("clipped-shapes.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/clipped");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("3 ungrouped");
  const boxes = page.locator("[data-ungrouped-for]");
  await expect(boxes).toHaveCount(3);
  await page.getByTestId("show-ungrouped").uncheck();
  await expect(boxes).toHaveCount(0);
  await page.getByTestId("show-ungrouped").check();
  await expect(boxes).toHaveCount(3);
  await page.getByTestId("select-ungrouped").click();
  await expect(page.locator("[data-selection-for]")).toHaveCount(3);
});

test("a selected SVG element can be dragged by its border onto a group card", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "clipped.svg", svg("clipped-shapes.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/clipped");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("3 ungrouped");
  await page.getByRole("button", { name: /New empty group/ }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("group-0")).toBeVisible();
  await page.locator(".diagram [data-dp-key]").first().click();
  const handle = page.locator("[data-selection-handle]");
  await expect(handle).toHaveCount(1);
  const b = (await handle.evaluate((h) => { const r = h.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
  await page.mouse.move(b.x + b.w / 2, b.y + 1);
  await page.mouse.down();
  const card = (await page.getByTestId("group-0").boundingBox())!;
  await page.mouse.move(b.x + b.w / 2 + 40, b.y + 60, { steps: 5 });
  await expect(page.locator(".drag-ghost")).toBeVisible();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped");
});

test("a gradient background that is not a rectangle does not block playback on the control screen (the full-diagram overlay is hidden there)", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "clipped.svg", svg("clipped-shapes.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/clipped");
  await expect(page.locator(".diagram [data-dp-key]")).toHaveCount(3);
  const keys = await page.locator(".diagram [data-dp-key]").evaluateAll((els) => els.map((e) => (e as SVGElement).dataset.dpKey!));
  const meta = { formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], groups: keys.map((k, i) => ({ id: `g${i}`, name: `S${i}`, notes: "", elements: [k] })) };
  await writeOnDisk(page, "clipped.json", JSON.stringify(meta));
  await page.goto("/#/library");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/control/clipped");
  await expect(page.getByTestId("partial-view").locator("svg")).toBeVisible();
  await expect(page.getByTestId("blocked")).toHaveCount(0);
});

test("Select inside adds a shape's contents; Draft groups makes one group per top-level shape and covers everything", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "layered.svg", svg("layered-architecture.svg"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/layered");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("16 ungrouped");
  // a click on the first element, then Select inside: the selection can only grow
  await page.locator(".diagram [data-dp-key]").first().click();
  await page.getByTestId("select-inside").click();
  const n = await page.locator("[data-selection-for]").count();
  expect(n).toBeGreaterThanOrEqual(1);
  await page.getByTestId("draft-groups").click();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  expect(await page.locator('[data-testid^="group-"]').count()).toBeGreaterThan(1);
});

test("the import option drafts groups once, only when it is ticked", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  for (const draft of [false, true]) {
    await freshLibrary(page);
    await page.evaluate(() => localStorage.removeItem("dp.settings"));
    await openSvgDialog(page);
    await page.getByTestId("svg-file").setInputFiles("samples/svg/layered-architecture.svg");
    const box = page.getByTestId("draft-on-import");
    await expect(box).not.toBeChecked(); // off by default
    if (draft) await box.check();
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.locator(".diagram svg")).toBeVisible();
    if (draft) {
      await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
      await expect(page.getByTestId("group-0")).toBeVisible();
    } else {
      await expect(page.getByTestId("ungrouped-count")).toHaveText("16 ungrouped");
      await expect(page.getByTestId("group-0")).toHaveCount(0);
    }
  }
});

test("Replace diagram keeps the groups across a re-export that inserts an element, moves a box and renames a label", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await writeOnDisk(page, "flat.svg", svg("flat-no-ids.svg"));
  await writeOnDisk(page, "flat.json", fs.readFileSync("samples/svg/flat-no-ids.json", "utf8"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/flat");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  const groupsBefore = await page.locator('[data-testid^="group-"]').count();

  // the "re-export": a new note inserted near the top (every later index shifts), the Server box and label moved right, Database renamed
  const edited = svg("flat-no-ids.svg")
    .replace('<rect x="30" y="80"', '<rect x="30" y="10" width="40" height="20" fill="#fde68a"/>\n  <rect x="30" y="80"')
    .replace('x="210" y="80"', 'x="224" y="80"').replace('<text x="280" y="116"', '<text x="294" y="116"')
    .replace(">Database<", ">DB<");
  expect(edited).not.toBe(svg("flat-no-ids.svg"));

  await page.getByTestId("replace-diagram").click();
  await page.getByTestId("replace-text").fill(edited);
  await expect(page.getByTestId("replace-report")).toBeVisible();
  await expect(page.getByTestId("replace-lost")).toHaveText("1 not found"); // the old "Database" label
  await expect(page.getByTestId("replace-added")).toHaveText("2 new"); // the note and the "DB" label
  await expect(page.getByTestId("replace-lost-list")).toContainText("Database");
  await page.getByTestId("replace-apply").click();

  // nothing was lost but the renamed label: it is reported as missing in its group, the two new elements are ungrouped
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped");
  expect(await page.locator('[data-testid^="group-"]').count()).toBe(groupsBefore);
  await expect(page.getByText(/need fixing/)).toBeVisible();
  // the diagram on screen is the new one
  await expect(page.locator(".diagram text", { hasText: "DB" })).toHaveCount(1);
  await page.getByRole("button", { name: "Save" }).click();
  const files = await diskFiles(page);
  expect(JSON.stringify(files)).toContain("flat.svg");
});

test("Replace diagram refuses text that is not an SVG and changes nothing until Apply", async ({ page }) => {
  await freshLibrary(page);
  await writeOnDisk(page, "flat.svg", svg("flat-no-ids.svg"));
  await writeOnDisk(page, "flat.json", fs.readFileSync("samples/svg/flat-no-ids.json", "utf8"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/flat");
  await page.getByTestId("replace-diagram").click();
  await page.getByTestId("replace-text").fill("<html>not an svg</html>");
  await expect(page.getByTestId("replace-error")).toBeVisible();
  await expect(page.getByTestId("replace-apply")).toBeDisabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
});
