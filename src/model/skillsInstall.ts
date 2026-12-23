/**
 * Installing the AI skills into a project folder (Phase 55), as pure functions: no file access here.
 *
 * The app ships a manifest (`public/ai-skills/manifest.json`, written by `scripts/build-skills.mjs`) listing the files to put in a project
 * and the sha-256 of each. An install writes them and records what it wrote in `.claude/diagram-player-skills.json`. A later visit compares
 * three things for every file: what the app ships, what is on disk, and what the last install wrote. That tells apart a file that is merely
 * old (safe to replace) from one the user has changed or one that is not ours at all (never replaced).
 */

export interface ManifestFile {
  /** Relative to the project root, with `/`. */
  path: string;
  sha256: string;
  size: number;
}

export interface SkillsManifest {
  version: string;
  skills: string[];
  files: ManifestFile[];
  /** The text of the block added to `AGENTS.md`. */
  agents: string;
}

/** `.claude/diagram-player-skills.json`: the version installed and the sha-256 of every file as it was written. */
export interface InstallRecord {
  version: string;
  files: Record<string, string>;
}

export const RECORD_PATH = ".claude/diagram-player-skills.json";
export const AGENTS_PATH = "AGENTS.md";
export const AGENTS_START = "<!-- diagram-player-skills:start -->";
export const AGENTS_END = "<!-- diagram-player-skills:end -->";

/**
 * - `new`: not on disk; will be written.
 * - `current`: on disk and identical to the shipped file.
 * - `update`: on disk exactly as an earlier install wrote it, and the app has a newer one; will be replaced.
 * - `edited`: an earlier install wrote it and the user has changed it since; kept unless the user chooses to overwrite.
 * - `foreign`: on disk but no install of ours wrote it (the user's own file at that path); never touched.
 */
export type FileState = "new" | "current" | "update" | "edited" | "foreign";

export interface PlanItem {
  path: string;
  state: FileState;
}

export interface InstallPlan {
  items: PlanItem[];
  /** `none`: nothing of ours is in the project. `current`: everything is as shipped. `outdated`: some files can be added or updated (files the user changed do not count). */
  status: "none" | "current" | "outdated";
  installedVersion: string | null;
  version: string;
  /** Paths that will be written, with and without the user's changes being overwritten. */
  writable: string[];
  writableWithEdits: string[];
}

/** Parses a record file; anything unreadable counts as no record. */
export function parseRecord(text: string | null): InstallRecord | null {
  if (!text) return null;
  try {
    const r = JSON.parse(text) as Partial<InstallRecord>;
    if (typeof r.version !== "string" || !r.files || typeof r.files !== "object") return null;
    const files: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.files)) if (typeof v === "string") files[k] = v;
    return { version: r.version, files };
  } catch {
    return null;
  }
}

/** What an install or update would do. `disk` has the sha-256 of each shipped file as it is in the project, or null when it is not there. */
export function planInstall(manifest: SkillsManifest, disk: Readonly<Record<string, string | null>>, record: InstallRecord | null): InstallPlan {
  const items: PlanItem[] = manifest.files.map((f) => {
    const on = disk[f.path] ?? null;
    if (on === null) return { path: f.path, state: "new" as const };
    if (on === f.sha256) return { path: f.path, state: "current" as const };
    const wrote = record?.files[f.path];
    if (wrote === undefined) return { path: f.path, state: "foreign" as const };
    return { path: f.path, state: on === wrote ? ("update" as const) : ("edited" as const) };
  });
  const ours = items.some((i) => i.state !== "new" && i.state !== "foreign") || record !== null;
  // a file the user changed is theirs to keep, so on its own it is not an update
  const todo = items.some((i) => i.state === "new" || i.state === "update");
  return {
    items,
    status: !ours ? "none" : todo ? "outdated" : "current",
    installedVersion: record?.version ?? null,
    version: manifest.version,
    writable: items.filter((i) => i.state === "new" || i.state === "update").map((i) => i.path),
    writableWithEdits: items.filter((i) => i.state === "new" || i.state === "update" || i.state === "edited").map((i) => i.path),
  };
}

/** The record after an install: what the install wrote, plus what it left alone and had recorded before. */
export function nextRecord(manifest: SkillsManifest, written: readonly string[], previous: InstallRecord | null): InstallRecord {
  const sha = new Map(manifest.files.map((f) => [f.path, f.sha256]));
  const files: Record<string, string> = {};
  // an earlier record of a file that was not rewritten stays, so a later visit still knows it was ours
  for (const [p, h] of Object.entries(previous?.files ?? {})) if (sha.has(p)) files[p] = h;
  for (const p of written) files[p] = sha.get(p)!;
  return { version: manifest.version, files };
}

/** `AGENTS.md` with our block added, or replaced if it is already there. Everything outside the markers is kept as it is. */
export function withAgentsBlock(existing: string | null, text: string): string {
  const block = `${AGENTS_START}\n${text.trim()}\n${AGENTS_END}`;
  if (existing === null || existing.trim() === "") return `# Agent instructions\n\n${block}\n`;
  const start = existing.indexOf(AGENTS_START);
  const end = existing.indexOf(AGENTS_END);
  if (start >= 0 && end > start) return existing.slice(0, start) + block + existing.slice(end + AGENTS_END.length);
  return `${existing.replace(/\s*$/, "")}\n\n${block}\n`;
}

/** The starter prompt shown on the page, for the user to copy. */
export const STARTER_PROMPT =
  "Use the skills in .claude/skills (start with build-presentation) to build a presentation in this project: <topic, audience and length>. Use templates from templates/ and pictures from images/, write the narration for every step, then run the validate command and fix anything it reports.";
