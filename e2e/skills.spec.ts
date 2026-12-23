import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// AI skills (Phase 55): the page installs the skills the app ships into the project folder, and updates them without touching the user's files.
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

const read = (page: Page, path: string) =>
  page.evaluate(async (path) => {
    try {
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
      const parts = path.split("/");
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      return await (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
    } catch { return null; }
  }, path);
const write = (page: Page, path: string, text: string) =>
  page.evaluate(async ([path, text]) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const parts = path!.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
    await w.write(text!);
    await w.close();
  }, [path, text]);

test("the menu link opens the page, which installs, then reports up to date", async ({ page }) => {
  await freshProject(page);
  await page.getByTestId("skills-link").click();
  await expect(page.getByTestId("skills-page")).toBeVisible();
  await expect(page.getByTestId("skills-status")).toContainText("Not installed in this project");

  await page.getByTestId("skills-install").click();
  await expect(page.getByTestId("skills-status")).toContainText("Installed and up to date");
  await expect(page.getByTestId("skills-result")).toContainText("Wrote 10 files");

  expect(await read(page, ".claude/skills/build-presentation/SKILL.md")).toContain("name: build-presentation");
  expect(await read(page, ".claude/skills/build-presentation/SKILL.md")).toContain("node .claude/tools/dp.mjs");
  expect(await read(page, ".claude/tools/dp.mjs")).toContain("check-templates");
  expect((await read(page, ".claude/tools/vendor/mermaid.min.js"))!.length).toBeGreaterThan(1_000_000);
  expect(await read(page, "AGENTS.md")).toContain("build-presentation");
  expect(JSON.parse((await read(page, ".claude/diagram-player-skills.json"))!).version).toMatch(/^[0-9a-f]{12}$/);
  await expect(page.getByTestId("skills-install")).toBeDisabled();
});

test("an edited skill is kept on update, and replaced only when asked; the user's own skill is never touched", async ({ page }) => {
  await freshProject(page);
  await page.goto("/#/skills");
  await page.getByTestId("skills-install").click();
  await expect(page.getByTestId("skills-status")).toContainText("Installed and up to date");

  await write(page, ".claude/skills/write-narration/SKILL.md", "my version");
  await write(page, ".claude/skills/mine/SKILL.md", "my own skill");
  await write(page, "AGENTS.md", "# Mine\n\nBe brief.\n");
  await page.reload();

  await expect(page.getByTestId("skills-status")).toContainText("Installed and up to date");
  await expect(page.getByTestId("skills-edited")).toContainText("write-narration/SKILL.md");
  await page.getByText(/skills and the tool/).click();
  await expect(page.getByTestId("skills-files")).toContainText("you changed it, kept");
  await expect(page.getByTestId("skills-install")).toBeDisabled();

  await page.getByLabel(/Also replace the file I changed/).check();
  await expect(page.getByTestId("skills-install")).toBeEnabled();
  await page.getByTestId("skills-install").click();
  await expect(page.getByTestId("skills-result")).toContainText("Wrote 1 file");
  expect(await read(page, ".claude/skills/write-narration/SKILL.md")).toContain("name: write-narration");
  expect(await read(page, ".claude/skills/mine/SKILL.md")).toBe("my own skill");
  await expect(page.getByTestId("skills-install")).toBeDisabled();

  // installing again (after an edit and with overwrite) does not duplicate the AGENTS.md block, and keeps the user's text
  await write(page, ".claude/skills/write-narration/SKILL.md", "edited again");
  await page.reload();
  await page.getByLabel(/Also replace the file I changed/).check();
  await page.getByTestId("skills-install").click();
  await expect(page.getByTestId("skills-result")).toContainText("Wrote 1 file");
  const agents = (await read(page, "AGENTS.md"))!;
  expect(agents).toContain("# Mine");
  expect(agents.split("diagram-player-skills:start").length).toBe(2);
});

test("the starter prompt is shown", async ({ page }) => {
  await freshProject(page);
  await page.goto("/#/skills");
  await expect(page.getByTestId("skills-prompt")).toContainText("build-presentation");
});

test("axe: the AI skills page, before and after installing", async ({ page }) => {
  const scan = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  await freshProject(page);
  await page.goto("/#/skills");
  await expect(page.getByTestId("skills-status")).toBeVisible();
  expect(await scan()).toEqual([]);
  await page.getByTestId("skills-install").click();
  await expect(page.getByTestId("skills-result")).toBeVisible();
  await page.getByText(/skills and the tool/).click();
  expect(await scan()).toEqual([]);
});
