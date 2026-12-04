import { expect, test } from "@playwright/test";
import { freshLibrary, seedPresentation, writeOnDisk } from "./helpers";

// Pinned props (Phase 39): a text pinned to a screen corner stays there at every step and does not scale with the diagram.
test("a pinned text sits in the top left corner of the audience view at every step", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "pin", "flowchart LR\n  A --> B --> C", [["n:A"], ["n:B", "e:L_A_B_0"], ["n:C", "e:L_B_C_0"]]);
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("pin.json")).getFile()).text();
  }));
  json.props = [{ id: "logo", kind: "text", text: "LOGO", x: 0, y: 0, fontSize: 20, color: "#111827", pin: { corner: "tl", inset: 2, size: 3 } }];
  await writeOnDisk(page, "pin.json", JSON.stringify(json));
  await page.goto("/#/control/pin");
  const logo = page.locator('[data-testid="partial-view"] [data-pinned-id="logo"]');
  await expect(logo).toBeVisible();
  const frame = (await page.getByTestId("partial-view").boundingBox())!;
  const at0 = (await logo.boundingBox())!;
  expect(at0.x - frame.x).toBeLessThan(frame.width * 0.05);
  expect(at0.y - frame.y).toBeLessThan(frame.width * 0.05);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowRight");
    const b = (await logo.boundingBox())!;
    expect(Math.abs(b.x - at0.x) + Math.abs(b.y - at0.y)).toBeLessThan(2); // same place at every step
  }
  // it is not drawn inside the diagram, so it is not part of the diagram's own picture
  await expect(page.locator('[data-testid="partial-view"] svg [data-prop-id="logo"]')).toHaveCount(0);
});

// The edit screen's canvas shows pinned props too, so the author sees the whole picture while editing.
test("a pinned text also shows on the edit screen's canvas", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  await seedPresentation(page, "pin2", "flowchart LR\n  A --> B", [["n:A"], ["n:B", "e:L_A_B_0"]]);
  const json = JSON.parse(await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    return (await (await dir.getFileHandle("pin2.json")).getFile()).text();
  }));
  json.props = [{ id: "logo", kind: "text", text: "LOGO", x: 0, y: 0, fontSize: 20, color: "#111827", pin: { corner: "tl", inset: 2, size: 3 } }];
  await writeOnDisk(page, "pin2.json", JSON.stringify(json));
  await page.goto("/#/setup/pin2");
  await expect(page.locator('.diagram [data-pinned-id="logo"]')).toBeVisible();
});
