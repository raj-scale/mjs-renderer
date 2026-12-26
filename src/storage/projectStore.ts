import { create } from "zustand";
import { validateName } from "../model/presentation";
import type { ProjectMeta, SearchEntry, SectionMeta } from "../model/project";
import { createChildFolder, folderPermission, imagesKey, isSupported, loadFolder, pickFolder, PROJECT_KEY, requestAccess, saveFolder } from "./folder";
import { ImageLibrary } from "./images";
import { ProjectRepository, type PresentationInfo, type SectionInfo, type StoryInfo } from "./project";
import { LibraryError } from "./repository";

export type ProjectPhase = "loading" | "unsupported" | "no-folder" | "needs-permission" | "ready";

export interface SectionNode {
  section: SectionInfo;
  presentations: PresentationInfo[];
  /** The section's story files (`<name>.story.md`); one with the name of a presentation folder is that presentation's story. */
  stories: StoryInfo[];
}

interface ProjectState {
  phase: ProjectPhase;
  /** The project root folder's name. */
  rootName: string;
  repo: ProjectRepository | null;
  tree: SectionNode[];
  /** project.yaml (title falls back to the folder name); `exists` is false until it is first saved. */
  project: (ProjectMeta & { exists: boolean }) | null;
  others: string[];
  /** The shared image folder (Phase 51): connected once per project in this browser. */
  imagePhase: "none" | "needs-permission" | "ready";
  imageName: string;
  images: ImageLibrary | null;
  chooseImages(): Promise<void>;
  reconnectImages(): Promise<void>;
  error: string | null;
  init(): Promise<void>;
  /** Opens an existing folder as the project root. */
  chooseRoot(): Promise<void>;
  /** Asks for a place, then makes a new project folder called `name` in it. Returns null, or a message for the name field. */
  createRoot(name: string): Promise<string | null>;
  reconnect(): Promise<void>;
  refresh(): Promise<void>;
  /** The following return null on success, or a message for the field that caused the problem. */
  addSection(title: string, nn?: number): Promise<{ error: string | null; folder?: string }>;
  addPresentation(section: string, title: string, nn?: number): Promise<{ error: string | null; folder?: string }>;
  saveSection(folder: string, meta: SectionMeta): Promise<string | null>;
  saveProject(meta: ProjectMeta): Promise<string | null>;
  savePresentation(section: string, folder: string, meta: ProjectMeta): Promise<string | null>;
  saveSlideTags(section: string, presentation: string, name: string, tags: string[]): Promise<string | null>;
  /** What the search looks in, read when asked and kept until the project changes. */
  searchIndex(): Promise<SearchEntry[]>;
  removeSection(folder: string): Promise<void>;
  removePresentation(section: string, folder: string): Promise<void>;
  /** Waits until the project is open (for a slide screen opened by its address). */
  ready(): Promise<ProjectRepository | null>;
}

let handle: FileSystemDirectoryHandle | undefined;
let starting: Promise<void> | null = null;
let indexCache: Promise<SearchEntry[]> | null = null;

export const useProject = create<ProjectState>((set, get) => {
  const attach = async (h: FileSystemDirectoryHandle) => {
    handle = h;
    set({ repo: new ProjectRepository(h as never, h.name), rootName: h.name, phase: "ready", error: null, tree: [], project: null, others: [], imagePhase: "none", imageName: "", images: null });
    await get().refresh();
    await openImages(h.name);
  };
  let imageHandle: FileSystemDirectoryHandle | undefined;
  const useImages = (h: FileSystemDirectoryHandle) => {
    imageHandle = h;
    set({ images: new ImageLibrary(h as never), imageName: h.name, imagePhase: "ready" });
    indexCache = null;
  };
  const openImages = async (project: string) => {
    try {
      const h = await loadFolder(imagesKey(project));
      if (!h) return;
      imageHandle = h;
      set({ imageName: h.name });
      if ((await folderPermission(h)) === "granted") useImages(h);
      else set({ imagePhase: "needs-permission" });
    } catch (e) {
      fail(e);
    }
  };
  const fail = (e: unknown) => set({ error: e instanceof Error ? e.message : String(e) });
  type Result<T> = { ok: true; value: T } | { ok: false; error: string };
  const guarded = async <T>(fn: () => Promise<T>): Promise<Result<T>> => {
    try {
      return { ok: true, value: await fn() };
    } catch (e) {
      if (e instanceof LibraryError) return { ok: false, error: e.message };
      throw e;
    }
  };

  return {
    phase: "loading",
    rootName: "",
    repo: null,
    tree: [],
    project: null,
    others: [],
    imagePhase: "none",
    imageName: "",
    images: null,
    error: null,

    init() {
      starting ??= (async () => {
        if (!isSupported()) return set({ phase: "unsupported" });
        try {
          const h = await loadFolder(PROJECT_KEY);
          if (!h) return set({ phase: "no-folder" });
          handle = h;
          set({ rootName: h.name });
          if ((await folderPermission(h)) === "granted") await attach(h);
          else set({ phase: "needs-permission" });
        } catch (e) {
          fail(e);
          set({ phase: "no-folder" });
        }
      })();
      return starting;
    },

    async chooseRoot() {
      try {
        const h = await pickFolder();
        await saveFolder(h, PROJECT_KEY);
        await attach(h);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        fail(e);
      }
    },

    async createRoot(name) {
      const bad = validateName(name.trim());
      if (bad) return bad;
      try {
        const parent = await pickFolder();
        const child = await createChildFolder(parent, name.trim());
        await saveFolder(child, PROJECT_KEY);
        await attach(child);
        await get().saveProject({ title: name.trim(), description: "", notes: "", tags: [] });
        return null;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return "";
        fail(e);
        return e instanceof Error ? e.message : String(e);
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
      indexCache = null;
      const { repo } = get();
      if (!repo) return;
      try {
        const tree: SectionNode[] = [];
        for (const section of await repo.listSections()) tree.push({ section, presentations: await repo.listPresentations(section.folder), stories: await repo.listStories(section.folder) });
        const project = await repo.readProject(), others = await repo.otherFolders();
        // a refresh of the project that was open before another one was chosen (the window gaining focus as the folder picker closes) must not paint over the new one
        if (get().repo !== repo) return;
        set({ tree, project, others, error: null });
      } catch (e) {
        if (get().repo === repo) fail(e);
      }
    },

    async addSection(title, nn) {
      const { repo } = get();
      if (!repo) return { error: "No project folder." };
      const r = await guarded(() => repo.createSection(title, nn));
      if (!r.ok) return { error: r.error };
      await get().refresh();
      return { error: null, folder: r.value };
    },

    async addPresentation(section, title, nn) {
      const { repo } = get();
      if (!repo) return { error: "No project folder." };
      const r = await guarded(() => repo.createPresentation(section, title, nn));
      if (!r.ok) return { error: r.error };
      await get().refresh();
      return { error: null, folder: r.value };
    },

    async saveSection(folder, meta) {
      const { repo } = get();
      if (!repo) return "No project folder.";
      const r = await guarded(() => repo.writeSection(folder, meta));
      await get().refresh();
      return r.ok ? null : r.error;
    },

    async saveProject(meta) {
      const { repo } = get();
      if (!repo) return "No project folder.";
      const r = await guarded(() => repo.writeProject(meta));
      await get().refresh();
      return r.ok ? null : r.error;
    },

    async savePresentation(section, folder, meta) {
      const { repo } = get();
      if (!repo) return "No project folder.";
      const r = await guarded(() => repo.writePresentation(section, folder, meta));
      indexCache = null;
      await get().refresh();
      return r.ok ? null : r.error;
    },

    async saveSlideTags(section, presentation, name, tags) {
      const { repo } = get();
      if (!repo) return "No project folder.";
      try {
        await repo.setSlideTags(section, presentation, name, tags);
        indexCache = null;
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },

    async searchIndex() {
      const { repo } = get();
      if (!repo) return [];
      indexCache ??= (async () => [...(await repo.searchIndex()), ...((await get().images?.searchEntries()) ?? [])])();
      try {
        return await indexCache;
      } catch (e) {
        indexCache = null;
        throw e;
      }
    },

    async chooseImages() {
      try {
        const h = await pickFolder();
        await saveFolder(h, imagesKey(get().rootName));
        useImages(h);
        const p = get().project;
        if (p && get().repo) await get().saveProject({ title: p.title, description: p.description, notes: p.notes, tags: p.tags, images: h.name });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        fail(e);
      }
    },

    async reconnectImages() {
      if (!imageHandle) return;
      try {
        if (await requestAccess(imageHandle)) useImages(imageHandle);
        else set({ error: "Access to the image folder was not granted." });
      } catch (e) {
        fail(e);
      }
    },

    async removeSection(folder) {
      await get().repo?.deleteSection(folder);
      await get().refresh();
    },

    async removePresentation(section, folder) {
      await get().repo?.deletePresentation(section, folder);
      await get().refresh();
    },

    async ready() {
      await get().init();
      return get().phase === "ready" ? get().repo : null;
    },
  };
});
