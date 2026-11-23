import { expect, test } from "@playwright/test";
import { freshLibrary, makeGroup, newPresentation } from "./helpers";

test("the divider between the diagram and the editor can be dragged, nudged, reset, and is remembered", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await newPresentation(page, "split", "flowchart LR\n  A --> B --> C");
  await makeGroup(page, ["n:A"]);

  const editor = page.getByTestId("editor-panel");
  const splitter = page.getByTestId("editor-splitter");
  const h0 = (await editor.boundingBox())!.height;

  const box = (await splitter.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 100, { steps: 5 });
  await page.mouse.up();
  const h1 = (await editor.boundingBox())!.height;
  expect(h1).toBeGreaterThan(h0 + 80); // dragging up makes the editor taller

  await splitter.focus();
  await page.keyboard.press("ArrowDown"); // 20px shorter
  expect((await editor.boundingBox())!.height).toBeLessThan(h1 - 10);

  expect(Number(await page.evaluate(() => localStorage.getItem("dp.editorHeight")))).toBeGreaterThan(h0 + 40); // remembered

  await page.getByTestId("editor-splitter").dblclick(); // back to the default
  expect(Math.abs((await editor.boundingBox())!.height - h0)).toBeLessThan(3);
});
