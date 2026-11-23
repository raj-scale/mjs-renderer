import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, writeOnDisk, sourceBox } from "./helpers";

// The shipped samples. The folder can also hold presentations a user created there (the app writes
// .json files and new .mmd files into whichever folder is the library), so list them explicitly.
const SHIPPED = ["ci-pipeline", "colored-boxes", "incident-response", "order-fulfilment", "request-flow", "sequence-login", "user-signup"];
const files = SHIPPED.map((n) => `${n}.mmd`);

test("every sample in samples/ is listed and renders as a flowchart with groupable elements", async ({ page }) => {
  for (const f of files) expect(fs.existsSync(`samples/${f}`), `${f} is missing from samples/`).toBe(true);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  for (const f of files) await writeOnDisk(page, f, fs.readFileSync(`samples/${f}`, "utf8"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  for (const f of files) {
    const name = f.replace(/\.mmd$/, "");
    await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("no groups yet");
  }
  for (const f of files) {
    const name = f.replace(/\.mmd$/, "");
    await page.goto(`/#/setup/${name}`);
    await expect(page.locator(".diagram svg")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    // the count settles once the diagram is indexed, so wait for it rather than reading it once
    await expect
      .poll(async () => Number((await page.getByTestId("ungrouped-count").innerText()).split(" ")[0]), { message: name })
      .toBeGreaterThan(5);
    await page.goto("/#/library");
  }
});

test("the annotated sample ignores its # group-N comments but keeps them in the file", async ({ page }) => {
  await freshLibrary(page);
  const text = fs.readFileSync("samples/request-flow.mmd", "utf8");
  await writeOnDisk(page, "request-flow.mmd", text);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/request-flow");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("19 ungrouped"); // 9 nodes + 10 edges
  await expect(await sourceBox(page)).toHaveValue(text);
});

test("colored-boxes: the colors written in the source show, and the app's group colors take over for the active group", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await freshLibrary(page);
  await writeOnDisk(page, "colored-boxes.mmd", fs.readFileSync("samples/colored-boxes.mmd", "utf8"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/colored-boxes");
  await expect(page.getByTestId("ungrouped-count")).toHaveText("7 ungrouped"); // 4 boxes and 3 arrows; the class lines add nothing

  const fill = (key: string) =>
    page.evaluate((k) => getComputedStyle(document.querySelector(`.diagram g.node[data-dp-key="${k}"] rect`)!).fill, key);
  expect(await fill("n:Idea")).toBe("rgb(254, 240, 138)"); // yellow
  expect(await fill("n:Build")).toBe("rgb(191, 219, 254)"); // blue
  expect(await fill("n:Test")).toBe("rgb(191, 219, 254)"); // blue
  expect(await fill("n:Ship")).toBe("rgb(187, 247, 208)"); // green

  // selecting a group makes its group color the highlight, replacing the source's color for those boxes only
  for (const k of ["n:Idea", "n:Build"]) await page.evaluate((key) => document.querySelector(`.diagram [data-dp-key="${key}"]`)!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })), k);
  await page.getByRole("button", { name: /Create group from selection/ }).click();
  const stroke = (key: string) =>
    page.evaluate((k) => getComputedStyle(document.querySelector(`.diagram g.node[data-dp-key="${k}"] rect`)!).stroke, key);
  expect(await fill("n:Idea")).not.toBe("rgb(254, 240, 138)"); // tinted with the group's color while the group is active
  expect(await fill("n:Build")).not.toBe("rgb(191, 219, 254)");
  expect(await stroke("n:Idea")).toBe("rgb(37, 99, 235)"); // the group's blue outline replaces the source's brown one
  expect(await fill("n:Ship")).toBe("rgb(187, 247, 208)"); // not in a group: still the source's green fill
  expect(await stroke("n:Ship")).toBe("rgb(245, 158, 11)"); // with the orange outline that marks an ungrouped element

  // when the group is no longer active the box goes back to the color written in the source, but keeps the group outline
  await page.evaluate(() => document.querySelector('.diagram [data-dp-key="n:Ship"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(await fill("n:Idea")).toBe("rgb(254, 240, 138)");
  expect(await fill("n:Build")).toBe("rgb(191, 219, 254)");
  expect(await stroke("n:Idea")).toBe("rgb(37, 99, 235)");
});

// Every shipped sample comes with a .json: groups in a sensible order, narration for each group, and some with references.
// This opens each pair for real, so a typo in an element key, a missed element, or an empty narration fails here.
for (const name of SHIPPED) {
  test(`${name}: the .json groups every element, has narration for every step, and plays through`, async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await freshLibrary(page);
    const meta = JSON.parse(fs.readFileSync(`samples/${name}.json`, "utf8"));
    await writeOnDisk(page, `${name}.mmd`, fs.readFileSync(`samples/${name}.mmd`, "utf8"));
    await writeOnDisk(page, `${name}.json`, fs.readFileSync(`samples/${name}.json`, "utf8"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));

    // the library reads it as a finished presentation
    await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText(String(meta.groups.length));
    await expect(page.getByRole("row", { name: new RegExp(name) })).not.toContainText("no groups yet");

    // the editor finds nothing wrong
    await page.goto(`/#/setup/${name}`);
    await expect(page.locator(".diagram svg")).toBeVisible();
    await expect(page.getByTestId("ungrouped-count")).toHaveText("0 ungrouped");
    await expect(page.getByText("need fixing")).toHaveCount(0);
    await expect(page.getByText("Playback is blocked")).toHaveCount(0);
    await expect(page.getByTestId("group-0").locator(".badge[aria-label='Has narration']")).toBeVisible();

    // and it plays: every step has its own narration on the control screen
    await page.goto("/#/library");
    await page.getByRole("row", { name: new RegExp(name) }).getByRole("button", { name: "Present" }).click();
    await expect(page.getByTestId("step-label")).toHaveText("Not started");
    await expect(page.getByTestId("blocked")).toHaveCount(0);
    for (const [i, g] of meta.groups.entries()) {
      await page.getByRole("button", { name: "Next ▶" }).click();
      await expect(page.getByTestId("step-label")).toHaveText(`Step ${i + 1} of ${meta.groups.length}`);
      await expect(page.getByTestId("narration")).toContainText(g.notes.slice(0, 40));
      await expect(page.getByTestId("narration")).not.toContainText("No narration for this step.");
    }
    for (const r of meta.references) await expect(page.getByRole("link", { name: r.label })).toHaveAttribute("href", r.url);
  });
}

test("the three samples that were already grouped keep their groups, names, and colors", async () => {
  // These were grouped in the app by hand. Narration was added to them; nothing else may change.
  const expected: Record<string, { groups: number; first: string }> = {
    "ci-pipeline": { groups: 12, first: "Group 1" },
    "colored-boxes": { groups: 4, first: "Group 1" },
    "order-fulfilment": { groups: 12, first: "Group 1" },
  };
  for (const [name, e] of Object.entries(expected)) {
    const meta = JSON.parse(fs.readFileSync(`samples/${name}.json`, "utf8"));
    expect(meta.groups, name).toHaveLength(e.groups);
    expect(meta.groups[0].name, name).toBe(e.first);
    expect(meta.groups.every((g: { color?: string }) => /^#[0-9a-f]{6}$/i.test(g.color ?? "")), name).toBe(true);
  }
});
