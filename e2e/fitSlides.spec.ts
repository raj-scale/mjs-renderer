import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { stubPicker } from "./helpers";
test("every slide of a presentation is fitted to the presentation window, not just the first", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => { const r = await navigator.storage.getDirectory(); await r.removeEntry("e2e-library", { recursive: true }).catch(() => {}); indexedDB.deleteDatabase("diagram-player-settings"); });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
  await page.getByRole("button", { name: "+ New section" }).first().click();
  await page.getByLabel("Section name").fill("S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const D = "samples/project/02-Deep-Dives/02-Intro-To-Multi-Agent/";
  const files: Record<string, string> = {};
  for (const f of ["02-key-statement", "08-fan-out-parallel"]) { files[f + ".json"] = fs.readFileSync(D + f + ".json", "utf8"); files[f + ".svg"] = fs.readFileSync(D + f + ".svg", "utf8"); }
  const assets: Record<string, string> = {};
  for (const f of ["02-key-statement", "08-fan-out-parallel"]) for (const a of fs.readdirSync(D + f + ".assets")) assets[f + ".assets/" + a] = fs.readFileSync(D + f + ".assets/" + a).toString("base64");
  await page.evaluate(async ({ files, assets }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (d: FileSystemDirectoryHandle, f: string, data: BlobPart) => { const w = await (await d.getFileHandle(f, { create: true })).createWritable(); await w.write(data); await w.close(); };
    for (const [f, d] of Object.entries(files)) await put(dir, f, d);
    for (const [p, b] of Object.entries(assets)) { const [folder, name] = p.split("/"); const sub = await dir.getDirectoryHandle(folder, { create: true }); await put(sub, name, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); }
    await put(dir, "presentation.json", JSON.stringify({ formatVersion: 1, slides: ["02-key-statement", "08-fan-out-parallel"] }));
  }, { files, assets });
  await page.reload();
  await page.getByRole("button", { name: "Present ▶" }).click();
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await pres.setViewportSize({ width: 1920, height: 1080 });
  await expect(pres.getByTestId("presentation")).toBeVisible();
  const w = () => pres.evaluate(() => { const s = document.querySelector(".present .canvas .static-diagram svg") as SVGSVGElement; return [s?.getBoundingClientRect().width, s?.getAttribute("style")]; });
  await expect.poll(async () => (await w())[0]).toBe(1920);
  await page.getByRole("link", { name: "Next slide ▶" }).click();
  await expect.poll(async () => (await w())[0]).toBe(1920);
});
