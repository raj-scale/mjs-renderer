import { expect, test } from "@playwright/test";
import { SAMPLE, SAMPLE_GROUPS, clickKey, diskFiles, freshLibrary, makeGroup, newPresentation, renameGroup, selectGroup, setSource, sourceBox } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1300 });
  await freshLibrary(page);
});

test("group the sample into the 8 groups from Thoughts.md, save, reload, and see it restored", async ({ page }) => {
  await newPresentation(page, "sample", SAMPLE);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("19 ungrouped");

  for (const keys of SAMPLE_GROUPS) await makeGroup(page, keys);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  await expect(page.getByText("8 groups")).toBeVisible();
  await expect(page.getByText("Playback is blocked")).toHaveCount(0);
  await expect(page.getByText("appears before")).toHaveCount(0);

  await expect(page.getByText("unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);

  const files = await diskFiles(page);
  const meta = JSON.parse(files["sample.json"]);
  expect(meta.groups.map((g: { elements: string[] }) => [...g.elements].sort())).toEqual(SAMPLE_GROUPS.map((g) => [...g].sort()));
  expect(files["sample.mmd"]).toBe(SAMPLE);

  await page.reload();
  await expect(page.getByText("8 groups")).toBeVisible();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  await selectGroup(page, 3);
  await expect(page.getByLabel("Name of group 3")).toHaveValue("Group 3");
});

test("selection: click, shift-click toggle, click empty clears, marquee selects", async ({ page }) => {
  await newPresentation(page, "sel", "flowchart LR\n  A --> B --> C");
  const btn = page.getByRole("button", { name: /Create group from selection/ });
  await clickKey(page, "n:A");
  await expect(btn).toContainText("(1)");
  await clickKey(page, "e:L_A_B_0", true);
  await clickKey(page, "n:C", true);
  await expect(btn).toContainText("(3)");
  await clickKey(page, "n:C", true);
  await expect(btn).toContainText("(2)");

  const box = (await page.locator(".diagram").boundingBox())!;
  await page.mouse.click(box.x + 3, box.y + 3);
  await expect(btn).toContainText("(0)");

  await page.mouse.move(box.x + 3, box.y + 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, box.y + box.height - 3, { steps: 5 });
  await page.mouse.up();
  await expect(btn).toContainText("(5)"); // 3 nodes + 2 edges
});

test("edit groups: rename, add selection, remove element, delete", async ({ page }) => {
  await newPresentation(page, "edit", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A", "n:B"]);
  await makeGroup(page, ["n:C"]);
  const editor = page.getByTestId("editor-panel");
  await renameGroup(page, 1, "Intro");
  await expect(page.getByTestId("group-0")).toContainText("Intro");

  await clickKey(page, "e:L_A_B_0"); // an ungrouped edge: nothing is being edited now, and it is selected
  await selectGroup(page, 2);
  await editor.getByRole("button", { name: "Add selection" }).click();
  await expect(editor).toContainText("A → B");
  await editor.getByRole("button", { name: "Remove C from group" }).click();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped"); // C and B → C

  await selectGroup(page, 1);
  await page.getByRole("button", { name: "Delete group 1" }).click();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("4 ungrouped");
  await expect(editor).toContainText("Select a group in the list"); // the deleted group is no longer being edited
  await selectGroup(page, 1);
  await expect(page.getByLabel("Name of group 1")).toHaveValue("Group 2");
});

test("source edits: impacted groups are flagged and can be remapped", async ({ page }) => {
  await newPresentation(page, "orphans", "flowchart LR\n  A --> B");
  await makeGroup(page, ["n:A", "n:B", "e:L_A_B_0"]);
  await setSource(page, "flowchart LR\n  A --> B2");
  await expect(page.getByText("1 group need fixing")).toBeVisible();
  await expect(page.getByTestId("ungrouped-count")).toHaveText("2 ungrouped");
  await expect(page.getByTestId("editor-panel")).toContainText("B (missing)");
  await expect(page.getByTestId("group-0")).toContainText("⚠ 2 missing"); // flagged in the list too
  await expect(page.getByText("Playback is blocked")).toBeVisible();

  await page.getByLabel("Remap B", { exact: true }).selectOption({ label: "B2" });
  await page.getByLabel("Remap A → B", { exact: true }).selectOption({ label: "A → B2" });
  await expect(page.getByText("need fixing")).toHaveCount(0);
  await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
  await expect(page.getByText("Playback is blocked")).toHaveCount(0);
});

test("warns when an edge is revealed before its endpoint", async ({ page }) => {
  await newPresentation(page, "order", "flowchart LR\n  A --> B");
  await makeGroup(page, ["n:A", "e:L_A_B_0"]);
  await expect(page.getByText("appears before")).toHaveCount(0);
  await makeGroup(page, ["n:B"]);
  await expect(page.getByTestId("group-0")).toContainText("⚠ order"); // flagged in the list
  await selectGroup(page, 1);
  await expect(page.getByTestId("editor-panel")).toContainText("A → B appears before B");
});

test("invalid source keeps the last good render; unsupported types are rejected", async ({ page }) => {
  await newPresentation(page, "errors", "flowchart LR\n  A --> B");
  await (await sourceBox(page)).fill("flowchart LR\n  A --> --> B");
  await expect(page.getByRole("alert").filter({ hasText: /Parse error|Syntax|Expecting|error/i })).toBeVisible();
  await expect(page.locator('.diagram [data-dp-key="n:A"]').first()).toBeVisible();

  await (await sourceBox(page)).fill("sequenceDiagram\n  A->>B: hi");
  await expect(page.getByRole("alert").filter({ hasText: "not supported yet" })).toBeVisible();
  await expect(page.locator('.diagram [data-dp-key="n:A"]').first()).toBeVisible();

  await (await sourceBox(page)).fill("flowchart LR\n  A --> B");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("unsaved changes: guard on leaving, and overwrite check when files changed on disk", async ({ page }) => {
  await newPresentation(page, "guard", "flowchart LR\n  A --> B");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);

  await makeGroup(page, ["n:A"]);
  await page.getByRole("link", { name: "← Library" }).click();
  await expect(page.getByRole("dialog")).toContainText("Leave without saving");
  await page.getByRole("button", { name: "Stay" }).click();
  await expect(page).toHaveURL(/#\/setup\/guard/);

  // changed outside the app
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const w = await (await dir.getFileHandle("guard.mmd", { create: true })).createWritable();
    await w.write("flowchart LR\n  X --> Y\n");
    await w.close();
  });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toContainText("changed outside the app");
  await page.getByRole("button", { name: "Overwrite" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
  expect((await diskFiles(page))["guard.mmd"]).toBe("flowchart LR\n  A --> B");

  await makeGroup(page, ["n:B"]);
  await page.getByRole("link", { name: "← Library" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL(/#\/library/);
});

test("strict security level neutralizes click directives, and classDef cannot defeat hiding", async ({ page }) => {
  const src = [
    "flowchart TD", "  A --> B",
    '  click A "javascript:alert(1)"', "  click B call alert()",
    "  classDef loud fill:#f00,stroke:#000,opacity:1", "  class A,B loud",
  ].join("\n");
  await newPresentation(page, "security", src);
  await expect(page.locator('.diagram [data-dp-key="n:A"]').first()).toBeVisible();
  const risky = await page.evaluate(() => {
    const svg = document.querySelector(".diagram svg")!;
    return {
      anchors: svg.querySelectorAll("a[href], a[*|href]").length,
      onclick: svg.querySelectorAll("[onclick]").length,
      jsUrl: svg.outerHTML.includes("javascript:"),
    };
  });
  expect(risky).toEqual({ anchors: 0, onclick: 0, jsUrl: false });

  // hiding wins over classDef: every element ends up with computed opacity 0
  const hidden = await page.evaluate(async (src) => {
    const { renderDiagram } = await import("/src/diagram/render.ts");
    const { applyVisibility } = await import("/src/diagram/apply.ts");
    const r = await renderDiagram(src);
    const host = document.createElement("div");
    host.innerHTML = r.svg;
    document.body.append(host);
    const idx = r.buildIndex(host.querySelector("svg") as unknown as SVGElement);
    applyVisibility(idx, new Set(), "instant");
    const hiddenAll = [...idx.elements.values()].every((e) => e.els.every((el) => getComputedStyle(el).opacity === "0" && getComputedStyle(el).pointerEvents === "none"));
    applyVisibility(idx, new Set(["n:A"]), "instant");
    const shown = getComputedStyle(idx.elements.get("n:A")!.els[0]).opacity === "1";
    return { hiddenAll, shown, count: idx.elements.size };
  }, src);
  expect(hidden).toEqual({ hiddenAll: true, shown: true, count: 3 });
});

test("an edge between two groups is clickable on its thin line via the wide hit area", async ({ page }) => {
  await newPresentation(page, "hit", "flowchart TD\n  A --> B");
  const hit = page.locator('.diagram [data-hit-for="e:L_A_B_0"]');
  await expect(hit).toHaveAttribute("stroke-width", "14");
  await setSource(page, "flowchart TD\n  A --> B");
  await clickKey(page, "e:L_A_B_0");
  await expect(page.getByRole("button", { name: /Create group from selection/ })).toContainText("(1)");
});
