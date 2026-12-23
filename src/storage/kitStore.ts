// The project's diagram kit on disk (Phase 57.4): the changes the user accepted, the icons, and the AI's suggestions. The same files the `dp`
// command line reads and writes (`diagram-kit/kit.json`, `icons/*.svg`, `suggestions/*.json`), so either can decide a suggestion.
import { decide, loadKit, parseIconSvg, planAccept, SuggestionSchema, type LoadedKit, type Suggestion } from "../model/kit";
import type { DirLike } from "./fsRepository";
import { readPath, writePath } from "./skillsInstaller";

const KIT = "diagram-kit";
const text = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null);

async function listNames(root: DirLike, parts: string[]): Promise<string[]> {
  let dir = root;
  try {
    for (const p of parts) dir = await dir.getDirectoryHandle(p);
  } catch {
    return [];
  }
  const out: string[] = [];
  for await (const e of dir.values()) if (e.kind === "file") out.push(e.name);
  return out.sort();
}

export interface KitState {
  loaded: LoadedKit;
  /** Names of the icons and tones the project added to the default kit. */
  own: { icons: string[]; tones: string[]; edges: string[] };
  suggestions: Suggestion[];
  /** Files that could not be read, so the page can say so instead of hiding them. */
  problems: string[];
}

export async function readKitState(root: DirLike): Promise<KitState> {
  const problems: string[] = [];
  let projectKit: unknown;
  const kitText = text(await readPath(root, `${KIT}/kit.json`));
  if (kitText) {
    try { projectKit = JSON.parse(kitText); } catch { problems.push("kit.json is not valid JSON, so it was ignored."); }
  }
  const projectIcons: Record<string, string> = {};
  for (const f of (await listNames(root, [KIT, "icons"])).filter((n) => n.endsWith(".svg"))) {
    const inner = parseIconSvg(text(await readPath(root, `${KIT}/icons/${f}`)) ?? "");
    if (inner) projectIcons[f.replace(/\.svg$/, "")] = inner;
    else problems.push(`icons/${f} is not plain shapes, so it was ignored.`);
  }
  const suggestions: Suggestion[] = [];
  for (const f of (await listNames(root, [KIT, "suggestions"])).filter((n) => n.endsWith(".json"))) {
    try { suggestions.push(SuggestionSchema.parse(JSON.parse(text(await readPath(root, `${KIT}/suggestions/${f}`)) ?? ""))); }
    catch { problems.push(`suggestions/${f} could not be read.`); }
  }
  suggestions.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const loaded = loadKit(projectKit, projectIcons);
  const pk = (projectKit ?? {}) as { tones?: object; edges?: object };
  return { loaded, own: { icons: Object.keys(projectIcons), tones: Object.keys(pk.tones ?? {}), edges: Object.keys(pk.edges ?? {}) }, suggestions, problems };
}

/** Accepts or declines one suggestion: an accepted one is written into the kit first, then the suggestion file records the decision. */
export async function decideSuggestion(root: DirLike, s: Suggestion, status: "accepted" | "declined", note?: string, now = new Date()): Promise<void> {
  const done = decide(s, status, now, note?.trim() || undefined);
  if (status === "accepted") {
    const kitText = text(await readPath(root, `${KIT}/kit.json`));
    let kitJson: unknown;
    try { kitJson = kitText ? JSON.parse(kitText) : undefined; } catch { throw new Error("kit.json is not valid JSON; fix it before accepting."); }
    for (const w of planAccept(s, kitJson)) await writePath(root, `${KIT}/${w.path}`, w.content);
  }
  await writePath(root, `${KIT}/suggestions/${s.id}.json`, JSON.stringify(done, null, 2) + "\n");
}
