import { z } from "zod";
import { isStyleName } from "./style/resolve";

/**
 * The project layout (Phase 49, DESIGN.md section 33), as pure functions: no file access here.
 *
 *   <project root>/
 *     NN-Section-Name/            section.md (title, description, notes)
 *       NN-Presentation-Name/     presentation.json (the order of the slides)
 *         <slide>.json + <slide>.mmd|.svg (+ <slide>.assets/)
 */

export const MAX_NUMBER = 99;
const FOLDER_RE = /^(\d{2})-(.+)$/;
const TITLE_MAX = 60;

export interface Numbered {
  /** The folder's name on disk. */
  folder: string;
  nn: number;
  /** The words after the number, hyphens as on disk (`Revenue-Leakage`). */
  slug: string;
}

export const pad = (n: number) => String(n).padStart(2, "0");

/** A title as the words of a folder name: spaces become hyphens, anything a folder name cannot hold is dropped. */
export function slugOf(title: string): string {
  return title
    .trim()
    .replace(/[^A-Za-z0-9 _.\-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-. ]+$/g, "");
}

/** The words of a folder's name as a title (`Revenue-Leakage` is `Revenue Leakage`). */
export const titleOf = (slug: string) => slug.replace(/-/g, " ");

/** Null when the title can be a folder name, otherwise what to tell the user. */
export function validateTitle(title: string): string | null {
  if (!title.trim()) return "Enter a name.";
  const slug = slugOf(title);
  if (!slug) return "Use letters or digits in the name.";
  if (slug.length > TITLE_MAX) return `Keep the name to ${TITLE_MAX} characters.`;
  return null;
}

export const folderName = (nn: number, title: string) => `${pad(nn)}-${slugOf(title)}`;

/** `03-Revenue-Leakage` is number 3, slug `Revenue-Leakage`. Anything else (no two digits, no name) is not part of the project. */
export function parseFolder(name: string): Numbered | null {
  const m = FOLDER_RE.exec(name);
  return m ? { folder: name, nn: Number(m[1]), slug: m[2]! } : null;
}

/** The next number in sequence: one more than the highest in use, or 1. Null when 99 is taken. */
export function nextNumber(used: readonly number[]): number | null {
  const n = used.length ? Math.max(...used) + 1 : 1;
  return n <= MAX_NUMBER ? n : null;
}

/** Null when `nn` can be used next to the siblings `taken` (folder names), otherwise a message. */
export function validateNumber(nn: unknown, taken: readonly Numbered[]): string | null {
  if (typeof nn !== "number" || !Number.isInteger(nn) || nn < 0 || nn > MAX_NUMBER) return `The number is two digits, 00 to ${MAX_NUMBER}.`;
  const clash = taken.find((t) => t.nn === nn);
  return clash ? `${pad(nn)} is already used by ${clash.folder}.` : null;
}

/** Folders that follow the naming scheme, by number. Two with one number (made by hand) keep their name order. */
export function sortNumbered(names: readonly string[]): Numbered[] {
  return names
    .map(parseFolder)
    .filter((n): n is Numbered => n !== null)
    .sort((a, b) => a.nn - b.nn || a.folder.localeCompare(b.folder));
}

// ---- tags and search (Phase 50) ----

export const MAX_TAGS = 30;
export const TAG_MAX = 40;

/** Tags as the user wants them kept: trimmed, spaces collapsed, no duplicates (case-insensitive, the first spelling stays), cut to size. */
export function normalizeTags(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = raw.replace(/\s+/g, " ").trim().slice(0, TAG_MAX).trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** What a person types in a tags box: names separated by commas, semicolons or new lines. */
export const parseTagsInput = (text: string): string[] => normalizeTags(text.split(/[,;\n]/));

/** A YAML `tags:` value: a flow list (`[a, "b c"]`) or plain comma-separated words. */
export function parseTagsValue(raw: string): string[] {
  const v = raw.trim().replace(/^\[/, "").replace(/\]$/, "");
  return normalizeTags(v.split(",").map((t) => yamlScalar(t)));
}

export const serializeTags = (tags: readonly string[]) => `[${normalizeTags(tags).map((t) => JSON.stringify(t)).join(", ")}]`;

/** One thing the search can find: a project, section, presentation or slide. */
export interface SearchEntry {
  level: "project" | "section" | "presentation" | "slide" | "image";
  title: string;
  description: string;
  tags: string[];
  /** Everything else worth matching (notes, group names, narration). */
  text: string;
  /** Where it opens, as a router path. */
  to: string;
  /** Where it lives, for the line under the title. */
  where: string;
}

export const searchWords = (q: string): string[] => q.toLowerCase().split(/[\s,]+/).filter(Boolean);

/**
 * Every word must appear somewhere in the entry. A word that is one of the tags counts most, then the title, then the description, then the rest.
 * Returns 0 for no match, otherwise a score to sort by.
 */
export function scoreEntry(e: SearchEntry, words: readonly string[]): number {
  if (words.length === 0) return 0;
  const tags = e.tags.map((t) => t.toLowerCase());
  const title = e.title.toLowerCase();
  const desc = e.description.toLowerCase();
  const rest = e.text.toLowerCase();
  let score = 0;
  for (const w of words) {
    const s = tags.includes(w) ? 10 : tags.some((t) => t.includes(w)) ? 6 : title.includes(w) ? 5 : desc.includes(w) ? 3 : rest.includes(w) ? 1 : 0;
    if (!s) return 0;
    score += s;
  }
  return score;
}

export function searchEntries(entries: readonly SearchEntry[], q: string): SearchEntry[] {
  const words = searchWords(q);
  return entries
    .map((e) => ({ e, s: scoreEntry(e, words) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.e.where.localeCompare(b.e.where) || a.e.title.localeCompare(b.e.title))
    .map((x) => x.e);
}

// ---- section.md ----

export interface SectionMeta {
  title: string;
  description: string;
  /** Free text under the front matter; the app keeps it as it is. */
  notes: string;
  tags: string[];
}

/** `section.md` is a small front-matter file: `title:` and `description:` lines between `---` rules, then free text. */
export function parseSectionMd(text: string, fallbackTitle: string): SectionMeta {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  const fields = new Map<string, string>();
  for (const line of (m?.[1] ?? "").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) fields.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  return {
    title: fields.get("title") || fallbackTitle,
    description: fields.get("description") ?? "",
    notes: (m ? m[2]! : text).trim(),
    tags: parseTagsValue(fields.get("tags") ?? ""),
  };
}

export function serializeSectionMd(s: SectionMeta): string {
  const one = (v: string) => v.replace(/\s*\r?\n\s*/g, " ").trim();
  const body = s.notes.trim();
  const tags = normalizeTags(s.tags ?? []);
  return `---\ntitle: ${one(s.title)}\ndescription: ${one(s.description)}\n${tags.length ? `tags: ${serializeTags(tags)}\n` : ""}---\n${body ? `\n${body}\n` : ""}`;
}

// ---- project.yaml ----

export const PROJECT_FILE = "project.yaml";

export interface ProjectMeta {
  title: string;
  description: string;
  /** Free text; the app keeps it as it is. */
  notes: string;
  tags: string[];
  /** The shared image folder this project uses (its name; the browser cannot follow a path, so the folder is connected once per browser). */
  images?: string;
  /** The diagram style slides use unless they say otherwise (Phase 50.5): a style name, or `none`. Read from `presentation.yaml`; the project's own file ignores it. */
  style?: string;
  /** The colour palette new slides use (Phase 68): a palette id. Read by `dp`; absent means the default (`night`). */
  palette?: string;
}

/** A presentation's `presentation.yaml`: the same fields as the project's, and the diagram style. */
export type PresentationMeta = ProjectMeta;
export const PRESENTATION_FILE = "presentation.yaml";

/** A YAML scalar as text: a double-quoted string is read as JSON, anything else as written. */
function yamlScalar(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      const x = JSON.parse(v);
      if (typeof x === "string") return x;
    } catch { /* fall through */ }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/**
 * `project.yaml` is a small YAML file with `title:`, `description:` and `notes:` (a one-line value, or a `|` block). Other keys are
 * ignored; a missing or unreadable file gives the fallback title and no text.
 */
export function parseProjectYaml(text: string | null, fallbackTitle: string): ProjectMeta {
  const fields = new Map<string, string>();
  const lines = (text ?? "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]!);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    if (/^[|>][+-]?$/.test(m[2]!.trim())) {
      const block: string[] = [];
      while (i + 1 < lines.length && (lines[i + 1]!.startsWith(" ") || lines[i + 1]!.trim() === "")) block.push(lines[++i]!);
      const indent = Math.min(...block.filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length), Infinity);
      fields.set(key, block.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join("\n").trim());
    } else {
      fields.set(key, yamlScalar(m[2]!));
    }
  }
  return { title: fields.get("title") || fallbackTitle, description: fields.get("description") ?? "", notes: fields.get("notes") ?? "", tags: parseTagsValue(fields.get("tags") ?? ""), ...(fields.get("images") ? { images: fields.get("images")! } : {}), ...(isStyleName(fields.get("style") ?? "") || fields.get("style") === "none" ? { style: fields.get("style")! } : {}), ...(/^[a-z][a-z0-9-]{0,23}$/.test(fields.get("palette") ?? "") ? { palette: fields.get("palette")! } : {}) };
}

export function serializeProjectYaml(m: ProjectMeta): string {
  const one = (v: string) => JSON.stringify(v.replace(/\s*\r?\n\s*/g, " ").trim());
  const notes = m.notes.trim();
  const tags = normalizeTags(m.tags ?? []);
  const out = `# Metadata. The app reads and writes it.\ntitle: ${one(m.title)}\ndescription: ${one(m.description)}\n${tags.length ? `tags: ${serializeTags(tags)}\n` : ""}${m.images ? `images: ${one(m.images)}\n` : ""}${m.style ? `style: ${one(m.style)}\n` : ""}${m.palette ? `palette: ${one(m.palette)}\n` : ""}`;
  return notes ? `${out}notes: |\n${notes.split(/\r?\n/).map((l) => (l ? `  ${l}` : "")).join("\n")}\n` : out;
}

// ---- the order of the slides ----

export const PresentationIndexSchema = z.object({
  formatVersion: z.literal(1),
  slides: z.array(z.string()),
});
export type PresentationIndex = z.infer<typeof PresentationIndexSchema>;

export const INDEX_FILE = "presentation.json";
/** Slide names the index file would collide with. */
export const RESERVED_SLIDE = "presentation";

export function parseIndex(text: string | null): string[] {
  if (!text) return [];
  try {
    const r = PresentationIndexSchema.safeParse(JSON.parse(text));
    return r.success ? r.data.slides : [];
  } catch {
    return [];
  }
}

export const serializeIndex = (slides: readonly string[]) => JSON.stringify({ formatVersion: 1, slides: [...slides] } satisfies PresentationIndex, null, 2) + "\n";

/**
 * The slides in order: those the index lists that still exist (spelled as on disk), then the ones it does not know, by name. A slide
 * deleted or added outside the app never breaks the list.
 */
export function reconcileOrder(listed: readonly string[], onDisk: readonly string[]): string[] {
  const byLower = new Map(onDisk.map((n) => [n.toLowerCase(), n]));
  const out: string[] = [];
  for (const n of listed) {
    const real = byLower.get(n.toLowerCase());
    if (real && !out.includes(real)) out.push(real);
  }
  for (const n of [...onDisk].sort((a, b) => a.localeCompare(b))) if (!out.includes(n)) out.push(n);
  return out;
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x!);
  return out;
}
