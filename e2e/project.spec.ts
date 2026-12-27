import { expect, test, type Page } from "@playwright/test";
import { stubPicker } from "./helpers";

// The project (Phase 49): a project folder of numbered sections, each with numbered presentations, each with slides in a chosen order.
async function freshProject(page: Page) {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await expect(page.getByTestId("welcome")).toBeVisible();
  await page.getByRole("button", { name: "Choose project folder…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
}

async function tree(page: Page) {
  return page.evaluate(async () => {
    const out: string[] = [];
    const walk = async (dir: FileSystemDirectoryHandle, prefix: string) => {
      for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
        out.push(prefix + name + (h.kind === "directory" ? "/" : ""));
        if (h.kind === "directory") await walk(h as FileSystemDirectoryHandle, prefix + name + "/");
      }
    };
    await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library"), "");
    return out.sort();
  });
}
async function readFile(page: Page, path: string) {
  return page.evaluate(async (path) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    const parts = path.split("/");
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
    return (await (await dir.getFileHandle(parts.at(-1)!)).getFile()).text();
  }, path);
}
async function addSection(page: Page, name: string, number?: string) {
  await page.getByRole("button", { name: "+ New section" }).first().click();
  await page.getByLabel("Section name").fill(name);
  if (number !== undefined) await page.getByLabel("Section number").fill(number);
}

test("a project root can be created by name in a place the user picks", async ({ page }) => {
  await stubPicker(page);
  await page.goto("/#/project");
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry("e2e-library", { recursive: true }).catch(() => {});
    indexedDB.deleteDatabase("diagram-player-settings");
  });
  await page.reload();
  await page.getByRole("button", { name: "Create new project folder…" }).click();
  await page.getByLabel("Project folder name").fill("Sales decks");
  await page.getByRole("button", { name: "Choose location…" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
  await expect(page.getByTestId("project-name")).toHaveText("Sales decks");
  // a new project also gets the title-slide templates every presentation starts from (Phase 73)
  expect(await tree(page)).toEqual(["Sales decks/", "Sales decks/project.yaml", "Sales decks/templates/", "Sales decks/templates/title-slide-dark/", "Sales decks/templates/title-slide-dark/template.yaml", "Sales decks/templates/title-slide-light/", "Sales decks/templates/title-slide-light/template.yaml", "Sales decks/templates/walkthrough-slide-dark/", "Sales decks/templates/walkthrough-slide-dark/template.yaml", "Sales decks/templates/walkthrough-slide-light/", "Sales decks/templates/walkthrough-slide-light/template.yaml"]);
});

test("sections and presentations are numbered folders, and no two siblings share a number", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "Revenue leakage");
  await expect(page.getByText("Folder: 01-Revenue-leakage")).toBeVisible(); // the next number is filled in
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Revenue-leakage$/);

  await addSection(page, "Fraud", "5");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/05-Fraud$/);
  // the same number again is refused, with the folder that has it
  await addSection(page, "Other", "05");
  await expect(page.getByRole("alert").filter({ hasText: "05 is already used by 05-Fraud" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
  await page.getByLabel("Section number").fill("06");
  await expect(page.getByText("Folder: 06-Other")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // presentations count from 01 inside each section
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("Intro to leaks");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Revenue-leakage\/01-Intro-to-leaks$/);

  expect(await tree(page)).toEqual([
    "01-Revenue-leakage/",
    "01-Revenue-leakage/01-Intro-to-leaks/",
    "01-Revenue-leakage/01-Intro-to-leaks/presentation.json",
    "01-Revenue-leakage/section.md",
    "05-Fraud/",
    "05-Fraud/section.md",
  ]);
  expect(await readFile(page, "01-Revenue-leakage/section.md")).toContain("title: Revenue leakage");
  await expect(page.getByRole("navigation", { name: "Project" })).toContainText("Intro to leaks");
});

test("a section's description is saved in section.md", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "Fraud");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Section description").fill("Where the money goes");
  await page.getByLabel("Section notes").fill("Ask finance.");
  await page.getByRole("button", { name: "Save section" }).click();
  await expect(page.getByRole("button", { name: "Save section" })).toBeDisabled();
  const md = await readFile(page, "01-Fraud/section.md");
  expect(md).toContain("description: Where the money goes");
  expect(md).toContain("Ask finance.");
});

test("slides are made in a presentation, put in order by dragging, and opened from the list", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByTestId("slides-empty")).toBeVisible();

  for (const n of ["one", "two", "three"]) {
    await page.getByTestId("new-slide").click();
    await page.getByLabel("Slide name").fill(n);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#/p/01-S/01-P/setup/${n}$`)); // a new slide opens in the editor
    await page.getByRole("link", { name: "← Slides" }).click();
    await expect(page.getByTestId("slide-row").filter({ hasText: n })).toBeVisible();
  }
  const names = () => page.getByTestId("slide-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-name")));
  expect(await names()).toEqual(["one", "two", "three"]);

  // drag "three" by its handle to the top
  const handle = (await page.getByRole("button", { name: "Move slide three" }).boundingBox())!;
  const top = (await page.getByTestId("slide-row").first().boundingBox())!;
  await page.mouse.move(handle.x + 5, handle.y + 5);
  await page.mouse.down();
  await page.mouse.move(handle.x + 5, handle.y - 30, { steps: 5 });
  await page.mouse.move(handle.x + 5, top.y + 5, { steps: 10 });
  await page.mouse.up();
  await expect.poll(names).toEqual(["three", "one", "two"]);
  await expect.poll(async () => JSON.parse(await readFile(page, "01-S/01-P/presentation.json")).slides).toEqual(["three", "one", "two"]);
  await page.reload();
  await expect.poll(names).toEqual(["three", "one", "two"]); // it is kept

  // a slide opens in the editor with its own screens inside the presentation
  await page.getByTestId("slide-row").first().getByRole("button", { name: "Edit" }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/setup\/three$/);
  await expect(page.locator(".diagram svg")).toBeVisible();
  expect(await tree(page)).toContain("01-S/01-P/three.mmd");
});

test("the presenter steps through the slides in the presentation's order", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-S\/01-P$/);
  // two slides with one group each, written straight into the folder, listed second-first
  await page.evaluate(async () => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    for (const n of ["a", "b"]) {
      await put(`${n}.mmd`, "flowchart LR\n  A --> B");
      await put(`${n}.json`, JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "instant", groups: [{ id: "g1", name: "G", notes: `Notes of ${n}`, elements: ["n:A", "n:B", "e:L_A_B_0"] }], references: [] }));
    }
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["b", "a"] }));
  });
  await page.reload();
  await expect(page.getByTestId("slide-row")).toHaveCount(2);
  await expect(page.getByTestId("slide-row").first()).toHaveAttribute("data-name", "b");
  await page.getByRole("button", { name: "Present ▶" }).click(); // the first slide in order
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/b$/);
  await expect(page.getByTestId("slide-nav")).toContainText("Slide 1 of 2");
  await page.getByRole("link", { name: "Next slide ▶" }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/a$/);
  await expect(page.getByTestId("slide-nav")).toContainText("Slide 2 of 2");
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByTestId("narration")).toContainText("Notes of a");
  // Previous at the start goes back to the end of the slide before; Next at the end goes on to the slide after
  await page.getByRole("button", { name: "Previous" }).click();
  await page.getByRole("button", { name: "◀ Previous slide" }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/b\?end=1$/);
  await expect(page.getByTestId("narration")).toContainText("Notes of b");
  await page.getByRole("button", { name: "Next slide ▶" }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/a$/);
});

test("the presenter's progress area shows the slides as thumbnails, where you are, and what comes next (Phase 61)", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-S\/01-P$/);
  await page.evaluate(async () => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    for (const n of ["a", "b", "c"]) {
      await put(`${n}.mmd`, "flowchart LR\n  A --> B --> C");
      await put(`${n}.json`, JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "instant", groups: [{ id: "g1", name: "Inputs", notes: "", elements: ["n:A", "n:B", "e:L_A_B_0"] }, { id: "g2", name: "Output", notes: "", elements: ["n:C", "e:L_B_C_0"] }], references: [] }));
    }
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["a", "b", "c"] }));
  });
  await page.reload();
  await page.getByRole("button", { name: "Present ▶" }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/a$/);
  const strip = page.getByTestId("slide-strip");
  await expect(strip.locator(".slide-card")).toHaveCount(3);
  await expect(strip.locator(".slide-card.current")).toHaveCount(1);
  await expect(strip.locator(".slide-card").first()).toHaveAttribute("data-current", "true");
  // the strip is the larger part of the progress area
  const widths = await page.getByTestId("progress").evaluate((el) => [(el.querySelector(".cue-slides") as HTMLElement).offsetWidth, (el.querySelector(".cue-where") as HTMLElement).offsetWidth]);
  expect(widths[0] / (widths[0] + widths[1])).toBeGreaterThan(0.65);
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page.getByTestId("next-up")).toContainText("Inputs");
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Step 1 of 2");
  await expect(page.getByTestId("next-up")).toContainText("Output");
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByTestId("step-label")).toHaveText("Step 2 of 2");
  await expect(page.getByTestId("next-up")).toContainText("Slide: b"); // the end of this slide: the next one is what comes
  await page.getByRole("button", { name: "Next slide ▶" }).first().click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/b$/);
  await expect(page.getByTestId("slide-strip").locator(".slide-card").nth(1)).toHaveAttribute("data-current", "true");
  // a thumbnail opens that slide
  await page.getByTestId("slide-strip").getByRole("link", { name: /Slide 3/ }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/c$/);
  await page.getByRole("button", { name: /Next/ }).click();
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByTestId("next-up")).toContainText("The end");
  // the highlighted slide starts again from its initial state when it is clicked; another slide opens at its start
  await expect(page.getByTestId("step-label")).toHaveText("Step 2 of 2");
  await page.getByTestId("slide-strip").locator(".slide-card.current a").click();
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/c$/);
  await page.getByRole("button", { name: /Next/ }).click();
  await page.getByTestId("slide-strip").getByRole("link", { name: /Slide 1/ }).click();
  await expect(page).toHaveURL(/#\/p\/01-S\/01-P\/control\/a$/);
  await expect(page.getByTestId("step-label")).toHaveText("Not started");
});

test("every slide is shown in the progress area at once, with the current one highlighted (Phase 62)", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-S\/01-P$/);
  const names = Array.from({ length: 14 }, (_, i) => `s${String(i + 1).padStart(2, "0")}`);
  await page.evaluate(async (names) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-S")).getDirectoryHandle("01-P");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    for (const n of names) {
      await put(`${n}.mmd`, "flowchart LR\n  A --> B");
      await put(`${n}.json`, JSON.stringify({ formatVersion: 1, diagramType: "flowchart", defaultRevealMode: "instant", groups: [{ id: "g1", name: "G", notes: "", elements: ["n:A", "n:B", "e:L_A_B_0"] }], references: [] }));
    }
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: names }));
  }, names);
  await page.goto("/#/p/01-S/01-P/control/s09");
  const cards = page.getByTestId("slide-strip").locator(".slide-card");
  await expect(cards).toHaveCount(14);
  await expect(page.getByTestId("slide-strip").locator(".slide-card.current")).toHaveCount(1);
  await expect(cards.nth(8)).toHaveAttribute("data-current", "true");
  // none of them is scrolled out of sight sideways: every card is inside the strip's box
  const box = await page.getByTestId("slide-strip").evaluate((el) => ({ scrolls: el.scrollWidth > el.clientWidth + 1, right: el.getBoundingClientRect().right, cards: [...el.children].map((c) => c.getBoundingClientRect().right) }));
  expect(box.scrolls).toBe(false);
  expect(Math.max(...box.cards)).toBeLessThanOrEqual(box.right + 1);
});

test("deleting a slide, a presentation and a section says what is lost and removes the folder", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("only");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("link", { name: "← Slides" }).click();
  await page.getByRole("button", { name: "Delete slide only" }).click();
  await expect(page.getByRole("dialog")).toContainText("permanently deletes");
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByTestId("slides-empty")).toBeVisible();
  await page.getByRole("button", { name: "Delete presentation…" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page).toHaveURL(/#\/project\/01-S$/);
  await page.getByRole("button", { name: "Delete section…" }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await expect(page.getByTestId("project-empty")).toBeVisible();
  expect(await tree(page)).toEqual([]);
});

test("the project home shows project.yaml and links to the sections", async ({ page }) => {
  await freshProject(page);
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("Sales");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("link", { name: "Diagram Player" }).click();
  await expect(page.getByTestId("project-home")).toBeVisible();
  await page.getByLabel("Project title").fill("Field kit");
  await page.getByLabel("Project description").fill("Everything for the road");
  await page.getByRole("button", { name: "Create project.yaml" }).click();
  await expect.poll(() => readFile(page, "project.yaml")).toContain('title: "Field kit"');
  await page.reload();
  await expect(page.getByRole("heading", { name: "Field kit" })).toBeVisible();
  // the home shows stories and presentations, not sections; a section is reached from the left panel
  await expect(page.getByTestId("section-card")).toHaveCount(0);
  await expect(page.getByTestId("project-no-items")).toBeVisible();
  await page.getByRole("link", { name: /Sales/ }).first().click();
  await expect(page).toHaveURL(/#\/project\/01-Sales/);
});

test("the flat library page points to the project screen when the folder is a project", async ({ page }) => {
  await freshProject(page);
  await page.getByRole("button", { name: "Create the first section" }).click();
  await page.getByLabel("Section name").fill("Sales");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Sales$/);
  await page.goto("/#/library");
  await page.getByRole("button", { name: "Choose library folder…" }).click();
  await expect(page.getByTestId("library-is-project")).toBeVisible();
  await page.getByRole("link", { name: "Open the project screen" }).click();
  await expect(page).toHaveURL(/#\/project$/);
});

test("each slide shows a thumbnail, saved as <slide>.png and redrawn when the slide changes", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "S");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("P");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-S\/01-P$/);
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("intro");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/intro$/);
  await page.goto("/#/project/01-S/01-P");
  await expect(page.getByTestId("slide-thumb").locator("img")).toBeVisible();
  await expect.poll(async () => (await tree(page)).includes("01-S/01-P/intro.png")).toBe(true);
  const size = await page.getByTestId("slide-thumb").locator("img").evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight]);
  expect(size[0]).toBeGreaterThan(100);
  // a click on the thumbnail opens it large, inside its dialog, so it can be read
  await page.getByRole("button", { name: "Enlarge slide intro" }).click();
  const big = page.getByRole("img", { name: /intro, large/ });
  await expect(big).toBeVisible();
  const [d, i] = [await page.getByRole("dialog").boundingBox(), await big.boundingBox()];
  expect(i!.width).toBeGreaterThan(300);
  expect(i!.x + i!.width).toBeLessThanOrEqual(d!.x + d!.width + 1);
  await page.keyboard.press("Escape");
  await expect(big).toHaveCount(0);
});

test("tags on every level make the project searchable", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "Sales");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Section tags").fill("revenue, quarterly");
  await page.getByRole("button", { name: "Save section" }).click();
  await expect.poll(() => readFile(page, "01-Sales/section.md")).toContain('tags: ["revenue", "quarterly"]');
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("Pipeline");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Sales\/01-Pipeline$/);
  await page.getByTestId("presentation-meta").locator("summary").click();
  await page.getByLabel("Presentation tags").fill("funnel");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect.poll(() => readFile(page, "01-Sales/01-Pipeline/presentation.yaml")).toContain('tags: ["funnel"]');
  await page.getByTestId("new-slide").click();
  await page.getByLabel("Slide name").fill("stages");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/stages$/);
  await page.goto("/#/project/01-Sales/01-Pipeline");
  await page.getByRole("button", { name: "Tags for slide stages" }).click();
  await page.getByLabel("Slide tags").fill("deal stages, crm");
  await page.getByRole("button", { name: "Save tags" }).click();
  await expect.poll(() => readFile(page, "01-Sales/01-Pipeline/stages.json")).toContain('"crm"');
  // search by a slide tag, a presentation tag and a section tag
  await page.getByLabel("Search the project").fill("crm");
  await expect(page.getByTestId("search-hit")).toHaveCount(1);
  await expect(page.getByTestId("search-hit")).toContainText("stages");
  await page.getByLabel("Search the project").fill("funnel");
  await expect(page.getByTestId("search-hit").first()).toContainText("Pipeline");
  await page.getByLabel("Search the project").fill("quarterly");
  await expect(page.getByTestId("search-hit").first()).toContainText("Sales");
  await page.getByTestId("search-hit").first().getByRole("link").first().click();
  await expect(page).toHaveURL(/#\/project\/01-Sales$/);
});

test("a walkthrough slide is marked in the slide list and in the presenter's progress area", async ({ page }) => {
  await freshProject(page);
  await addSection(page, "Lessons");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("button", { name: "+ New presentation" }).first().click();
  await page.getByLabel("Presentation name").fill("Talk");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/#\/project\/01-Lessons\/01-Talk$/);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#0b1020"/></svg>`;
  const meta = (extra: object) => JSON.stringify({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], groups: [{ id: "g1", name: "One", notes: "Hello.", elements: [] }], props: [], ...extra });
  await page.evaluate(async ({ svg, a, b }) => {
    let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("e2e-library");
    dir = await (await dir.getDirectoryHandle("01-Lessons")).getDirectoryHandle("01-Talk");
    const put = async (f: string, d: string) => { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(d); await w.close(); };
    await put("a.svg", svg); await put("a.json", a); await put("b.svg", svg); await put("b.json", b);
    await put("presentation.json", JSON.stringify({ formatVersion: 1, slides: ["a", "b"] }));
  }, { svg, a: meta({}), b: meta({ walkthrough: true }) });
  await page.reload();
  const rows = page.getByTestId("slide-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByTestId("walkthrough-badge")).toHaveCount(0);
  await expect(rows.nth(1).getByTestId("walkthrough-badge")).toBeVisible();
  await page.goto("/#/p/01-Lessons/01-Talk/control/a");
  await expect(page.getByTestId("slide-strip").locator("[data-walkthrough=true]")).toHaveCount(1);
  await expect(page.getByTestId("slide-strip").locator("li").nth(1)).toHaveAttribute("data-walkthrough", "true");
});
