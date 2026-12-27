// Phase 72: a story file (`<name>.story.md`), the instructor's description of a presentation (DESIGN.md section 48).
// Pure: no DOM. Every text is inline Markdown.

/** `slide` is the name of the slide that shows this page, when the author or the AI recorded it (optional). */
export interface StoryPage { title: string; onScreen: string[]; footnote: string; slide?: string }
/**
 * A walkthrough (Phase 75): the instructor shows something live (a notebook, a tool) instead of a drawn page. `description` is what it is for,
 * `objectives` are the learning objectives the presentation screen shows, `references` are the components demonstrated. `suggested` is set
 * while the AI's suggestion waits for the instructor to accept it.
 */
export interface StoryWalkthrough { title: string; description: string; objectives: string[]; references: string[]; suggested?: boolean; slide?: string }
export interface StoryScene { title: string; summary: string; pages: StoryPage[]; walkthroughs?: StoryWalkthrough[] }
export interface Story { title: string; prefix: string; name: string; episode: string; scenes: StoryScene[] }

export const STORY_EXT = ".story.md";
export const STORY_NAME_RE = /^(\d{2})-(.+)$/;

export const storyFile = (name: string) => `${name}${STORY_EXT}`;
export const storyNameOf = (file: string) => (file.endsWith(STORY_EXT) ? file.slice(0, -STORY_EXT.length) : null);

export const emptyPage = (): StoryPage => ({ title: "", onScreen: [""], footnote: "" });
export const emptyWalkthrough = (): StoryWalkthrough => ({ title: "", description: "", objectives: [""], references: [""] });
export const emptyScene = (): StoryScene => ({ title: "", summary: "", pages: [] });

/** A new story: the template's skeleton with one empty scene. */
export function newStory(title: string, nn: number, name: string): Story {
  return { title: title.trim(), prefix: String(nn).padStart(2, "0"), name, episode: "", scenes: [emptyScene()] };
}

const clean = (s: string) => s.replace(/\r/g, "").trim();

export function serializeStory(s: Story): string {
  const out: string[] = [];
  const block = (head: string, body: string) => { out.push(`# ${head}`, clean(body), ""); };
  block("Title", s.title);
  block("Prefix", s.prefix);
  block("Name", s.name);
  block("Episode", s.episode);
  s.scenes.forEach((sc, i) => {
    out.push(`## Scene ${i + 1}: ${clean(sc.title)}`.trimEnd(), "");
    if (clean(sc.summary)) out.push(clean(sc.summary), "");
    sc.pages.forEach((pg, j) => {
      out.push(`#### Page ${i + 1}.${j + 1}: ${clean(pg.title)}`.trimEnd());
      const bullets = pg.onScreen.map(clean).filter(Boolean);
      if (bullets.length) out.push("**On screen**", ...bullets.map((b) => `* ${b.replace(/\n+/g, " ")}`), "");
      else out.push("");
      if (clean(pg.footnote)) out.push("**Footnote**", clean(pg.footnote), "");
      if (pg.slide?.trim()) out.push("**Slide**", pg.slide.trim(), "");
    });
    (sc.walkthroughs ?? []).forEach((w, j) => {
      out.push(`#### Walkthrough ${i + 1}.${j + 1}: ${clean(w.title)}`.trimEnd());
      if (clean(w.description)) out.push("**Description**", clean(w.description), "");
      const obj = w.objectives.map(clean).filter(Boolean), refs = w.references.map(clean).filter(Boolean);
      if (obj.length) out.push("**Objectives**", ...obj.map((b) => `* ${b.replace(/\n+/g, " ")}`), "");
      if (refs.length) out.push("**References**", ...refs.map((b) => `* ${b.replace(/\n+/g, " ")}`), "");
      if (w.suggested) out.push("**Suggested**", "");
      if (w.slide?.trim()) out.push("**Slide**", w.slide.trim(), "");
      if (!clean(w.description) && !obj.length && !refs.length && !w.suggested && !w.slide?.trim()) out.push("");
    });
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

const FIELD = /^#\s+(title|prefix|name|episode)\s*$/i;
const SCENE = /^##\s+scene\b\s*[\d.]*\s*:?\s*(.*)$/i;
const PAGE = /^#{3,4}\s+page\b\s*[\d.]*\s*:?\s*(.*)$/i;
const BULLET = /^\s*[*\-+]\s+(.*)$/;
const ON_SCREEN = /^\*\*on screen\*\*/i;
const FOOTNOTE = /^\*\*footnote\*\*/i;
const SLIDE = /^\*\*slide\*\*/i;
const WALK = /^#{3,4}\s+walkthrough\b\s*[\d.]*\s*:?\s*(.*)$/i;
const W_DESC = /^\*\*description\*\*/i;
const W_OBJ = /^\*\*objectives\*\*/i;
const W_REF = /^\*\*references\*\*/i;
const W_SUG = /^\*\*suggested\*\*/i;

/** Reads a story file. Tolerant: text the template did not expect is kept in the nearest summary or episode. */
export function parseStory(text: string): Story {
  const s: Story = { title: "", prefix: "", name: "", episode: "", scenes: [] };
  type Where = { k: "none" } | { k: "field"; f: "title" | "prefix" | "name" | "episode" } | { k: "scene" } | { k: "onscreen" } | { k: "footnote" } | { k: "slide" } | { k: "page" } | { k: "wdesc" } | { k: "wobj" } | { k: "wref" } | { k: "wnone" };
  let where: Where = { k: "none" };
  const fields: Record<string, string[]> = { title: [], prefix: [], name: [], episode: [] };
  const summaries = new Map<StoryScene, string[]>();
  const foot = new Map<StoryPage, string[]>();
  const wdesc = new Map<StoryWalkthrough, string[]>();
  let scene: StoryScene | null = null, page: StoryPage | null = null, walk: StoryWalkthrough | null = null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const f = FIELD.exec(line), sc = SCENE.exec(line), pg = PAGE.exec(line), wk = WALK.exec(line);
    if (f) { where = { k: "field", f: f[1]!.toLowerCase() as never }; scene = null; page = null; walk = null; continue; }
    if (sc) { scene = { title: sc[1]!.trim(), summary: "", pages: [] }; page = null; walk = null; s.scenes.push(scene); summaries.set(scene, []); where = { k: "scene" }; continue; }
    if (wk && scene) { walk = { title: wk[1]!.trim(), description: "", objectives: [], references: [] }; (scene.walkthroughs ??= []).push(walk); wdesc.set(walk, []); page = null; where = { k: "wnone" }; continue; }
    if (pg && scene) { walk = null; page = { title: pg[1]!.trim(), onScreen: [], footnote: "" }; scene.pages.push(page); foot.set(page, []); where = { k: "page" }; continue; }
    if (/^#\s/.test(line)) { where = { k: "none" }; scene = null; page = null; walk = null; continue; } // a heading the template does not have (its own title)
    if (page && ON_SCREEN.test(line)) { where = { k: "onscreen" }; continue; }
    if (page && FOOTNOTE.test(line)) { where = { k: "footnote" }; const rest = line.replace(FOOTNOTE, "").trim(); if (rest) foot.get(page)!.push(rest); continue; }
    if (walk) {
      if (W_DESC.test(line)) { where = { k: "wdesc" }; const rest = line.replace(W_DESC, "").trim(); if (rest) wdesc.get(walk)!.push(rest); continue; }
      if (W_OBJ.test(line)) { where = { k: "wobj" }; continue; }
      if (W_REF.test(line)) { where = { k: "wref" }; continue; }
      if (W_SUG.test(line)) { walk.suggested = true; where = { k: "wnone" }; continue; }
      if (SLIDE.test(line)) { where = { k: "slide" }; const rest = line.replace(SLIDE, "").trim(); if (rest) walk.slide = rest; continue; }
      if (where.k === "slide") { if (line.trim() && !walk.slide) walk.slide = line.trim(); continue; }
      if (where.k === "wdesc") wdesc.get(walk)!.push(line);
      else if (where.k === "wobj" || where.k === "wref") {
        const list = where.k === "wobj" ? walk.objectives : walk.references, b = BULLET.exec(line);
        if (b) list.push(b[1]!.trim()); else if (line.trim() && list.length) list[list.length - 1] += ` ${line.trim()}`;
      }
      continue;
    }
    if (page && SLIDE.test(line)) { where = { k: "slide" }; const rest = line.replace(SLIDE, "").trim(); if (rest) page.slide = rest; continue; }
    if (where.k === "slide" && page) { if (line.trim() && !page.slide) page.slide = line.trim(); continue; }
    if (where.k === "field") fields[where.f]!.push(line);
    else if (where.k === "scene" && scene) summaries.get(scene)!.push(line);
    else if (where.k === "onscreen" && page) { const b = BULLET.exec(line); if (b) page.onScreen.push(b[1]!.trim()); else if (line.trim() && page.onScreen.length) page.onScreen[page.onScreen.length - 1] += ` ${line.trim()}`; }
    else if (where.k === "footnote" && page) foot.get(page)!.push(line);
  }
  const join = (l: string[]) => l.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  s.title = join(fields.title!); s.prefix = join(fields.prefix!); s.name = join(fields.name!).split("\n")[0]!.trim(); s.episode = join(fields.episode!);
  for (const [sc, l] of summaries) sc.summary = join(l);
  for (const [pg, l] of foot) pg.footnote = join(l);
  for (const [w, l] of wdesc) w.description = join(l);
  return s;
}

/** Null when the story is fine to save, otherwise what is wrong. `file` is the name the story is saved under (without `.story.md`). */
export function validateStory(s: Story, file: string): string | null {
  if (!s.title.trim()) return "The story needs a title.";
  if (!STORY_NAME_RE.test(file)) return `"${file}" is not NN-name.`;
  if (s.name && s.name !== file) return `The name "${s.name}" must match the file name "${file}".`;
  return null;
}

/** The text of a story as plain words, for a list or a search. */
export const plainText = (md: string) => md.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1").replace(/`(.+?)`/g, "$1");

const slugOf = (t: string) => t.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * The slide that shows a page: the one the page names (`**Slide**`), else the one whose name (without its number) is the page title
 * or starts with it, or the page title starts with it. Null when nothing matches, which the story screen shows as a placeholder.
 */
export function slideForPage<T extends { title: string; slide?: string }>(page: T, slides: readonly string[]): string | null {
  if (page.slide && slides.includes(page.slide)) return page.slide;
  const want = slugOf(page.title);
  if (!want) return null;
  const bare = (n: string) => slugOf(n.replace(/^\d+[-_ ]*/, ""));
  return slides.find((n) => bare(n) === want) ?? slides.find((n) => { const b = bare(n); return b.length >= 6 && (b.startsWith(want) || want.startsWith(b)); }) ?? null;
}
