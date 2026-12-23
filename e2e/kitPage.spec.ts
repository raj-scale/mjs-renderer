import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// Diagram kit (Phase 57.4): the AI's suggestions are reviewed on a page; accepting writes into the project's kit, declining is remembered.
async function freshProject(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
}
const write = (page: Page, path: string, text: string) =>
  page.evaluate(async ([path, text]) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const parts = path!.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
    await w.write(text!);
    await w.close();
  }, [path, text]);
const read = (page: Page, path: string) =>
  page.evaluate(async (path) => {
    try {
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
      const parts = path.split("/");
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      return await (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
    } catch { return null; }
  }, path);

const base = { status: "pending", createdAt: "2026-12-18T10:00:00.000Z", slide: "03-data-pipeline" };
const SUGG = {
  "icon-orb": { ...base, id: "icon-orb", type: "icon", name: "orb", reason: "The launch step needs an orb", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/></svg>' },
  "tone-teal": { ...base, id: "tone-teal", type: "tone", name: "teal", reason: "A fourth accent colour", color: "#14b8a6", createdAt: "2026-12-18T10:01:00.000Z" },
  "edge-type-optional": { ...base, id: "edge-type-optional", type: "edge-type", name: "optional", reason: "Optional paths are dotted", color: "#8a93ad", width: 2, dash: [3, 6], createdAt: "2026-12-18T10:02:00.000Z" },
  "feature-loop": { ...base, id: "feature-loop", type: "feature", name: "loop", reason: "The retry slide", description: "A circular layout for a cycle of four to six stages", createdAt: "2026-12-18T10:03:00.000Z" },
};

test("suggestions are previewed, accepted or declined, and the kit changes on disk", async ({ page }) => {
  await freshProject(page);
  for (const [id, s] of Object.entries(SUGG)) await write(page, `diagram-kit/suggestions/${id}.json`, JSON.stringify(s));
  await page.getByTestId("kit-link").click();
  await expect(page.getByTestId("kit-page")).toBeVisible();
  await expect(page.getByTestId("kit-pending").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("kit-suggestion-icon-orb").locator("svg.kit-icon circle")).toHaveCount(1); // drawn as the kit would draw it
  await expect(page.getByTestId("kit-suggestion-feature-loop")).toContainText("Accepting only records the request");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.getByTestId("kit-accept-icon-orb").click();
  await expect(page.getByTestId("kit-pending").locator("li")).toHaveCount(3);
  expect(await read(page, "diagram-kit/icons/orb.svg")).toContain("<circle");
  await expect(page.getByTestId("kit-icons")).toContainText("orb (yours)");

  await page.getByLabel("Note on teal").fill("Four tones are enough");
  await page.getByTestId("kit-decline-tone-teal").click();
  await expect(page.getByTestId("kit-pending").locator("li")).toHaveCount(2);
  expect(await read(page, "diagram-kit/kit.json")).toBeNull(); // a decline changes nothing in the kit
  const declined = JSON.parse((await read(page, "diagram-kit/suggestions/tone-teal.json"))!);
  expect(declined).toMatchObject({ status: "declined", note: "Four tones are enough" });

  await page.getByTestId("kit-accept-edge-type-optional").click();
  await expect(page.getByTestId("kit-pending").locator("li")).toHaveCount(1);
  expect(JSON.parse((await read(page, "diagram-kit/kit.json"))!).edges.optional).toEqual({ color: "#8a93ad", width: 2, dash: [3, 6] });
  await page.getByTestId("kit-accept-feature-loop").click();
  await expect(page.getByTestId("kit-none")).toBeVisible();

  await page.locator(".kit-decided summary").click();
  await expect(page.getByTestId("kit-decided")).toContainText("Four tones are enough");
  await page.reload(); // what was decided is on disk, not in memory
  await expect(page.getByTestId("kit-none")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("a suggestion file with an unsafe icon is previewed as a warning, never drawn", async ({ page }) => {
  await freshProject(page);
  await write(page, "diagram-kit/suggestions/icon-evil.json", JSON.stringify({ ...SUGG["icon-orb"], id: "icon-evil", name: "evil", svg: '<svg viewBox="0 0 24 24"><script>window.__pwned=1</script><circle r="3" onload="window.__pwned=1"/></svg>' }));
  await page.goto("/#/kit");
  await expect(page.getByTestId("kit-suggestion-icon-evil")).toBeVisible();
  await expect(page.getByTestId("kit-suggestion-icon-evil").locator("svg")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await page.getByTestId("kit-accept-icon-evil").click();
  await expect(page.getByRole("alert")).toContainText("not plain shapes"); // and it cannot be accepted either
  expect(await read(page, "diagram-kit/icons/evil.svg")).toBeNull();
});
