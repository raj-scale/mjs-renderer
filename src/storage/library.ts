import { create } from "zustand";
import { FsRepository } from "./fsRepository";
import type { LibraryEntry, LibraryRepository } from "./repository";
import { LibraryError } from "./repository";
import { insertPageGroup } from "../model/flow";
import { emptyMeta, emptySvgMeta, validateName, type Meta, type SourceKind } from "../model/presentation";
import { folderPermission, forgetFolder, isSupported, loadFolder, pickFolder, requestAccess, saveFolder } from "./folder";

export type LibraryPhase = "loading" | "unsupported" | "no-folder" | "needs-permission" | "ready";

export const STARTER_SOURCE = "flowchart TD\n    A([Start]) --> B[Step one]\n    B --> C([End])\n";

interface LibraryState {
  phase: LibraryPhase;
  folderName: string;
  repo: LibraryRepository | null;
  entries: LibraryEntry[];
  error: string | null;
  init(): Promise<void>;
  chooseFolder(): Promise<void>;
  reconnect(): Promise<void>;
  refresh(): Promise<void>;
  /** Returns null on success, or a message for the name field. */
  checkName(name: string): Promise<string | null>;
  /** Creates a Mermaid starter by default, or an SVG presentation from the given text. */
  createPresentation(name: string, from?: { kind?: SourceKind; source?: string; /** Library names to add as page groups, in order (Phase 41). */ pages?: string[] }): Promise<string | null>;
  remove(name: string): Promise<void>;
  /** Which presentation folder the slide screens are working in (Phase 49); empty for the old flat library. */
  scope: string;
  /** Points the library at one presentation folder of a project: its slides are the entries (Phase 49). */
  attachDir(dir: FileSystemDirectoryHandle, scope: string, reserved: readonly string[]): Promise<void>;
  /** Lets go of a presentation folder, so the old flat library can load again. */
  detach(): void;
}

let handle: FileSystemDirectoryHandle | undefined;

/** True when the library folder looks like a project root (a project.yaml, or numbered section folders), which the flat library cannot show. */
export async function looksLikeProject(): Promise<boolean> {
  if (!handle) return false;
  try {
    for await (const e of (handle as unknown as { values(): AsyncIterable<{ kind: string; name: string }> }).values()) {
      if ((e.kind === "file" && e.name === "project.yaml") || (e.kind === "directory" && /^\d{2}-./.test(e.name))) return true;
    }
  } catch { /* unreadable: say nothing */ }
  return false;
}

export const useLibrary = create<LibraryState>((set, get) => {
  const attach = async (h: FileSystemDirectoryHandle) => {
    handle = h;
    set({ repo: new FsRepository(h as never), folderName: h.name, phase: "ready", error: null });
    await get().refresh();
  };
  const fail = (e: unknown) => set({ error: e instanceof Error ? e.message : String(e) });

  return {
    phase: "loading",
    folderName: "",
    repo: null,
    entries: [],
    error: null,
    scope: "",

    async attachDir(dir, scope, reserved) {
      handle = undefined;
      set({ repo: new FsRepository(dir as never, { reserved }), folderName: dir.name, phase: "ready", error: null, scope });
      await get().refresh();
    },

    detach() {
      handle = undefined;
      set({ repo: null, entries: [], phase: "loading", folderName: "", error: null, scope: "" });
    },

    async init() {
      if (!isSupported()) return set({ phase: "unsupported" });
      try {
        const h = await loadFolder();
        if (!h) return set({ phase: "no-folder" });
        handle = h;
        set({ folderName: h.name });
        if ((await folderPermission(h)) === "granted") await attach(h);
        else set({ phase: "needs-permission" });
      } catch (e) {
        fail(e);
        set({ phase: "no-folder" });
      }
    },

    async chooseFolder() {
      try {
        const h = await pickFolder();
        await saveFolder(h);
        await attach(h);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // user cancelled the picker
        fail(e);
      }
    },

    async reconnect() {
      if (!handle) return;
      try {
        if (await requestAccess(handle)) await attach(handle);
        else set({ error: "Access to the folder was not granted." });
      } catch (e) {
        fail(e);
      }
    },

    async refresh() {
      const { repo } = get();
      if (!repo) return;
      try {
        set({ entries: await repo.list(), error: null });
      } catch (e) {
        fail(e);
      }
    },

    async checkName(name) {
      const { repo } = get();
      const bad = validateName(name);
      if (bad) return bad;
      if (repo && (await repo.exists(name))) return `"${name}" already exists.`;
      return null;
    },

    async createPresentation(name, from) {
      const { repo } = get();
      if (!repo) return "No library folder.";
      try {
        const withPages = (m: Meta) => (from?.pages ?? []).reduce((acc, p) => insertPageGroup(acc, p), m);
        if (from?.kind === "svg") await repo.create({ name, source: from.source ?? "", meta: withPages(emptySvgMeta()) });
        else await repo.create({ name, source: from?.source ?? STARTER_SOURCE, meta: withPages(emptyMeta()) });
        await get().refresh();
        return null;
      } catch (e) {
        if (e instanceof LibraryError) return e.message;
        throw e;
      }
    },

    async remove(name) {
      const { repo } = get();
      if (!repo) return;
      try {
        await repo.delete(name);
      } catch (e) {
        fail(e);
      }
      await get().refresh();
    },
  };
});

export { forgetFolder };
