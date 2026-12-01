import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { freshLibrary, selectGroup, writeOnDisk } from "./helpers";

async function open(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await freshLibrary(page);
  await writeOnDisk(page, "incident-response.mmd", fs.readFileSync("samples/incident-response.mmd", "utf8"));
  // the sample as shipped: the samples folder can also be someone's library, with labels they placed by hand
  const meta = JSON.parse(fs.readFileSync("samples/incident-response.json", "utf8"));
  for (const g of meta.groups) {
    delete g.labelOffset;
    delete g.showLabel;
  }
  await writeOnDisk(page, "incident-response.json", JSON.stringify(meta, null, 2));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.goto("/#/setup/incident-response");
  await expect(page.locator(".diagram svg").first()).toBeVisible();
  await selectGroup(page, 2);
}
const editor = (page: Page) => page.getByTestId("editor-panel");

for (const size of [{ width: 1800, height: 1000 }, { width: 1500, height: 900 }, { width: 1280, height: 800 }]) {
  test(`group editor at ${size.width}px wide: clear sections, nothing clipped or overflowing, controls on one row`, async ({ page }) => {
    await open(page, size);
    const e = editor(page);

    // three titled sections, plus the identity header
    await expect(e.getByRole("heading", { level: 2 })).toHaveText(["Narration", "Label on the diagram", /^Elements \(\d+\)$/]);
    await expect(e.getByText(/^Group 2 of 11$/)).toBeVisible();

    // nothing spills sideways
    const overflowX = await e.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflowX).toBeLessThanOrEqual(1);

    // the narration and label sections show all of their content (the panel scrolls if it has to; sections never cut themselves off)
    const clipped = await e.evaluate((el) => [...el.querySelectorAll<HTMLElement>(".ed-narration, .ed-labelcard")].map((c) => ({ name: c.className, extra: c.scrollHeight - c.clientHeight })));
    for (const c of clipped) expect(c.extra, `${c.name} is cut off`).toBeLessThanOrEqual(1);

    // identity and actions share one row where there is room for them
    const name = (await e.getByLabel("Name of group 2").boundingBox())!;
    const select = (await e.getByRole("button", { name: "Select elements" }).boundingBox())!;
    if (size.width >= 1500) expect(Math.abs(name.y + name.height / 2 - (select.y + select.height / 2))).toBeLessThan(30);

    // consistent control sizes
    const labelField = (await e.getByLabel("Label of group 2").boundingBox())!;
    expect(Math.round(labelField.height)).toBe(36);
    for (const b of ["Select elements", "Add selection", "Delete group 2"]) {
      expect(Math.round((await e.getByRole("button", { name: b }).boundingBox())!.height), b).toBe(34);
    }

    // everything can be reached: scroll to the bottom and the effects are there, and scrolling to the elements shows them
    await e.evaluate((el) => el.scrollTo(0, 99999));
    await expect(e.getByTestId("effects-editor")).toBeInViewport();
    await e.getByTestId("editor-elements").scrollIntoViewIfNeeded();
    await expect(e.getByTestId("editor-elements")).toBeVisible();
    await expect(e.getByRole("button", { name: /^Remove .* from group$/ }).first()).toBeInViewport();
  });
}

test("the narration box is large, and the diagram above it keeps a usable height", async ({ page }) => {
  await open(page, { width: 1500, height: 900 });
  const narration = (await editor(page).getByRole("textbox", { name: /^Narration for/ }).boundingBox())!;
  expect(narration.width).toBeGreaterThan(380);
  expect(narration.height).toBeGreaterThan(110);
  const diagram = (await page.locator(".diagram").boundingBox())!;
  expect(diagram.height).toBeGreaterThan(300);
});

test("the label section only shows its options when there is a label, and says what it is for", async ({ page }) => {
  await open(page, { width: 1500, height: 900 });
  const e = editor(page);
  await expect(e.getByText("One line of text shown next to this group while it is active")).toBeVisible();
  await e.getByLabel("Label of group 2").fill("");
  await expect(e.getByRole("checkbox", { name: "Show in presentation" })).toHaveCount(0);
  await expect(e.getByTestId("label-placement")).toHaveCount(0);
  await e.getByLabel("Label of group 2").fill("Hello");
  await expect(e.getByText("5/60")).toBeVisible(); // a character count while typing
  await expect(e.getByRole("checkbox", { name: "Show in presentation" })).toBeVisible();
  await expect(e.getByTestId("label-placement")).toHaveText("Placed automatically");
});

test("secondary text and the placement pills are readable (contrast)", async ({ page }) => {
  await open(page, { width: 1500, height: 900 });
  const AxeBuilder = (await import("@axe-core/playwright")).default;
  const v = (await new AxeBuilder({ page }).include('[data-testid="editor-panel"]').withRules(["color-contrast"]).analyze()).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(v).toEqual([]);
});
