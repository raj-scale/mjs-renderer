// Phase 72: a story file (`<name>.story.md`), the instructor's description of a presentation (DESIGN.md section 48).
// Pure: no DOM. Every text is inline Markdown.

export interface StoryPage { title: string; onScreen: string[]; footnote: string }
export interface StoryScene { title: string; summary: string; pages: StoryPage[] }
export interface Story { title: string; prefix: string; name: string; episode: string; scenes: StoryScene[] }

export const STORY_EXT = ".story.md";
export const STORY_NAME_RE = /^(\d{2})-(.+)$/;

export const storyFile = (name: string) => `${name}${STORY_EXT}`;
export const storyNameOf = (file: string) => (file.endsWith(STORY_EXT) ? file.slice(0, -STORY_EXT.length) : null);

export const emptyPage = (): StoryPage => ({ title: "", onScreen: [""], footnote: "" });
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

/** Reads a story file. Tolerant: text the template did not expect is kept in the nearest summary or episode. */
export function parseStory(text: string): Story {
  const s: Story = { title: "", prefix: "", name: "", episode: "", scenes: [] };
  type Where = { k: "none" } | { k: "field"; f: "title" | "prefix" | "name" | "episode" } | { k: "scene" } | { k: "onscreen" } | { k: "footnote" } | { k: "page" };
  let where: Where = { k: "none" };
  const fields: Record<string, string[]> = { title: [], prefix: [], name: [], episode: [] };
  const summaries = new Map<StoryScene, string[]>();
  const foot = new Map<StoryPage, string[]>();
  let scene: StoryScene | null = null, page: StoryPage | null = null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const f = FIELD.exec(line), sc = SCENE.exec(line), pg = PAGE.exec(line);
    if (f) { where = { k: "field", f: f[1]!.toLowerCase() as never }; scene = null; page = null; continue; }
    if (sc) { scene = { title: sc[1]!.trim(), summary: "", pages: [] }; page = null; s.scenes.push(scene); summaries.set(scene, []); where = { k: "scene" }; continue; }
    if (pg && scene) { page = { title: pg[1]!.trim(), onScreen: [], footnote: "" }; scene.pages.push(page); foot.set(page, []); where = { k: "page" }; continue; }
    if (/^#\s/.test(line)) { where = { k: "none" }; scene = null; page = null; continue; } // a heading the template does not have (its own title)
    if (page && ON_SCREEN.test(line)) { where = { k: "onscreen" }; continue; }
    if (page && FOOTNOTE.test(line)) { where = { k: "footnote" }; const rest = line.replace(FOOTNOTE, "").trim(); if (rest) foot.get(page)!.push(rest); continue; }
    if (where.k === "field") fields[where.f]!.push(line);
    else if (where.k === "scene" && scene) summaries.get(scene)!.push(line);
    else if (where.k === "onscreen" && page) { const b = BULLET.exec(line); if (b) page.onScreen.push(b[1]!.trim()); else if (line.trim() && page.onScreen.length) page.onScreen[page.onScreen.length - 1] += ` ${line.trim()}`; }
    else if (where.k === "footnote" && page) foot.get(page)!.push(line);
  }
  const join = (l: string[]) => l.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  s.title = join(fields.title!); s.prefix = join(fields.prefix!); s.name = join(fields.name!).split("\n")[0]!.trim(); s.episode = join(fields.episode!);
  for (const [sc, l] of summaries) sc.summary = join(l);
  for (const [pg, l] of foot) pg.footnote = join(l);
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
