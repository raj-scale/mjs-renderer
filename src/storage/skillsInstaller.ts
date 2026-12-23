import { AGENTS_PATH, RECORD_PATH, nextRecord, parseRecord, planInstall, withAgentsBlock, type InstallPlan, type InstallRecord, type SkillsManifest } from "../model/skillsInstall";
import type { DirLike } from "./fsRepository";

/** The AI skills the app ships (Phase 55): read from the app's own files, written into the project folder. */

const BASE = () => `${import.meta.env?.BASE_URL ?? "/"}ai-skills/`;

export async function fetchManifest(fetcher: typeof fetch = fetch): Promise<SkillsManifest> {
  const res = await fetcher(`${BASE()}manifest.json`, { cache: "no-store" });
  if (!res.ok) throw new Error("The skills are not part of this build. Run npm run build:skills.");
  return (await res.json()) as SkillsManifest;
}

async function fetchBytes(path: string, fetcher: typeof fetch): Promise<Uint8Array> {
  const res = await fetcher(`${BASE()}${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${path} from the app.`);
  return new Uint8Array(await res.arrayBuffer());
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const isNotFound = (e: unknown) => e instanceof DOMException && e.name === "NotFoundError";

async function dirOf(root: DirLike, parts: string[], create: boolean): Promise<DirLike | null> {
  let dir = root;
  for (const name of parts) {
    try {
      dir = await dir.getDirectoryHandle(name, { create });
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }
  return dir;
}

/** The bytes of a file at a `/` path under `root`, or null when there is none. */
export async function readPath(root: DirLike, path: string): Promise<Uint8Array | null> {
  const parts = path.split("/");
  const name = parts.pop()!;
  const dir = await dirOf(root, parts, false);
  if (!dir) return null;
  try {
    return new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer());
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

export async function writePath(root: DirLike, path: string, data: Uint8Array | string): Promise<void> {
  const parts = path.split("/");
  const name = parts.pop()!;
  const dir = (await dirOf(root, parts, true))!;
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}

export interface InstallState {
  manifest: SkillsManifest;
  plan: InstallPlan;
  record: InstallRecord | null;
}

/** What is in the project now compared with what the app ships. */
export async function inspectInstall(root: DirLike, manifest: SkillsManifest): Promise<InstallState> {
  const disk: Record<string, string | null> = {};
  for (const f of manifest.files) {
    const bytes = await readPath(root, f.path);
    disk[f.path] = bytes ? await sha256Hex(bytes) : null;
  }
  const recordBytes = await readPath(root, RECORD_PATH);
  const record = parseRecord(recordBytes ? new TextDecoder().decode(recordBytes) : null);
  return { manifest, plan: planInstall(manifest, disk, record), record };
}

export interface InstallResult {
  written: string[];
  /** Files left alone, with why. */
  kept: { path: string; why: "edited" | "foreign" }[];
}

/** Writes what the plan allows, then the record and the `AGENTS.md` block. With `overwriteEdited`, files the user changed are replaced too. */
export async function runInstall(root: DirLike, state: InstallState, opts: { overwriteEdited?: boolean } = {}, fetcher: typeof fetch = fetch): Promise<InstallResult> {
  const { manifest, plan, record } = state;
  const todo = opts.overwriteEdited ? plan.writableWithEdits : plan.writable;
  // fetch everything first, so a failed download leaves the project untouched
  const bytes = new Map<string, Uint8Array>();
  for (const path of todo) bytes.set(path, await fetchBytes(path, fetcher));
  for (const [path, data] of bytes) {
    const want = manifest.files.find((f) => f.path === path)!.sha256;
    if ((await sha256Hex(data)) !== want) throw new Error(`${path} did not download correctly. Reload the app and try again.`);
  }
  for (const [path, data] of bytes) await writePath(root, path, data);
  await writePath(root, RECORD_PATH, JSON.stringify(nextRecord(manifest, todo, record), null, 2) + "\n");
  const existing = await readPath(root, AGENTS_PATH);
  await writePath(root, AGENTS_PATH, withAgentsBlock(existing ? new TextDecoder().decode(existing) : null, manifest.agents));
  const kept = plan.items.flatMap((i) => (i.state === "foreign" || (i.state === "edited" && !opts.overwriteEdited) ? [{ path: i.path, why: i.state as "edited" | "foreign" }] : []));
  return { written: todo, kept };
}
