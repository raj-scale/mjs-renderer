import { expect, type Page } from "@playwright/test";
import fs from "node:fs";

export const SAMPLE = fs.readFileSync("tests/fixtures/sample.mmd", "utf8");

/** The 8 groups from Thoughts.md in first-appearance order (1,2,5,3,4,7,6,8). */
export const SAMPLE_GROUPS: string[][] = [
  ["n:A", "n:B", "e:L_A_B_0"],
  ["n:C", "e:L_B_C_0"],
  ["n:D", "n:F", "e:L_C_D_0", "e:L_D_F_0"],
  ["n:E", "e:L_C_E_0"],
  ["e:L_E_B_0"],
  ["n:G", "e:L_F_G_0"],
  ["n:H", "e:L_F_H_0", "e:L_H_E_0"],
  ["n:I", "e:L_G_I_0"],
];

/** Headless Chromium cannot show the native folder picker; use an OPFS directory instead. */
export async function stubPicker(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library", { create: true });
  });
}

export async function freshLibrary(page: Page) {
  await stubPicker(page);
  await page.goto("/#/library"); // the older flat library; the project home is /#/project
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose library folder…" }).click();
  await expect(page.getByText("No presentations yet")).toBeVisible();
}

/** Creates a presentation through the library page and leaves the browser on its setup screen. */
export async function newPresentation(page: Page, name: string, source?: string) {
  await page.getByRole("button", { name: "New presentation" }).click();
  await page.getByLabel("Presentation name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/#\/setup\//);
  if (source !== undefined) await setSource(page, source);
}

/** The Mermaid source box. The panel is collapsed when the edit screen opens, so this opens it first. */
export async function sourceBox(page: Page) {
  const box = page.getByLabel("Mermaid source", { exact: true });
  await box.waitFor({ state: "attached" }); // the edit screen may still be loading
  if (!(await box.isVisible())) await page.getByRole("button", { name: "Show Mermaid source" }).click();
  await expect(box).toBeVisible();
  return box;
}

export async function setSource(page: Page, source: string) {
  await (await sourceBox(page)).fill(source);
  await expect(page.locator(".diagram svg")).toBeVisible();
}

/** Clicks an element by key. Dispatches the event directly because edge centres are often not on the line. */
export async function clickKey(page: Page, key: string, additive = false) {
  await page.evaluate(
    ({ key, additive }) => {
      const el = document.querySelector(`.diagram [data-hit-for="${key}"], .diagram [data-dp-key="${key}"]`);
      if (!el) throw new Error(`no element ${key}`);
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: additive }));
    },
    { key, additive },
  );
}

export async function makeGroup(page: Page, keys: string[]) {
  for (const [i, k] of keys.entries()) await clickKey(page, k, i > 0);
  await page.getByRole("button", { name: /Create group from selection/ }).click();
}

export async function diskFiles(page: Page) {
  return page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const out: Record<string, string> = {};
    for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
      if (h.kind === "file") out[name] = await (await h.getFile()).text(); // an assets folder is not a file
    }
    return out;
  });
}

/** Clicks Save and waits until the unsaved-changes marker is gone, so disk reads see the new files. */
export async function save(page: Page) {
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("unsaved changes")).toHaveCount(0);
}

/** Writes a presentation straight into the library folder (faster than building it through the UI). */
export async function seedPresentation(page: Page, name: string, source: string, groups: string[][], extra: { notes?: boolean; references?: boolean; mode?: "animated" | "instant" } = {}) {
  const meta = {
    formatVersion: 1,
    diagramType: "flowchart",
    defaultRevealMode: extra.mode ?? "instant",
    groups: groups.map((elements, i) => ({ id: `g${i + 1}`, name: `Group ${i + 1}`, notes: extra.notes ? `Say this at step ${i + 1}.` : "", elements })),
    references: extra.references
      ? [{ id: "r1", label: "Runbook", url: "https://wiki.example.com/runbook" }, { id: "r2", label: "Dashboard", url: "https://dash.example.com" }]
      : [],
  };
  await page.evaluate(
    async ({ name, source, meta }) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
      for (const [file, data] of [[`${name}.mmd`, source], [`${name}.json`, JSON.stringify(meta, null, 2)]]) {
        const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
        await w.write(data);
        await w.close();
      }
    },
    { name, source, meta },
  );
  await page.reload();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();
}

/** Keys of the diagram elements currently fully visible on a player page, sorted. */
export const shownKeys = (page: Page) =>
  page.evaluate(() => {
    const keys = new Set<string>();
    document.querySelectorAll<SVGElement>("[data-dp-key]").forEach((el) => {
      if (getComputedStyle(el).opacity === "1") keys.add(el.dataset.dpKey!);
    });
    return [...keys].sort();
  });

/** Simulates an edit made outside the app: writes a file in the library folder. */
export async function writeOnDisk(page: Page, file: string, data: string) {
  await page.evaluate(async ({ file, data }) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }, { file, data });
}

/** Simulates deleting a file outside the app. */
export async function removeOnDisk(page: Page, file: string) {
  await page.evaluate(async (file) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    await dir.removeEntry(file);
  }, file);
}

/** Selects the nth group (1-based, in list order) so it opens in the group editor. */
export async function selectGroup(page: Page, n: number) {
  await page.getByTestId(`group-${n - 1}`).click();
  await expect(page.getByTestId(`group-${n - 1}`)).toHaveAttribute("aria-current", "true");
}

/** Renames the nth group through the group editor. */
export async function renameGroup(page: Page, n: number, name: string) {
  await selectGroup(page, n);
  await page.getByLabel(`Name of group ${n}`).fill(name);
}

/** Writes the narration of the nth group through the group editor. */
export async function writeNarration(page: Page, n: number, text: string) {
  await selectGroup(page, n);
  await page.getByRole("textbox", { name: /^Narration for/ }).fill(text);
}

/** The names of the groups in the list, in order. */
export const groupNames = (page: Page) => page.locator('[data-testid^="group-"] .gname').evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));

/** Hides the "Go fullscreen" hint on the presentation window. The window opens in fullscreen by default, which has no hint, so this does nothing then. */
export async function hideFullscreenHint(pres: Page) {
  const hide = pres.getByRole("button", { name: "Hide this hint" });
  if (await hide.count()) await hide.click();
}
