import { create } from "zustand";
import { useLibrary } from "../storage/library";
import { LibraryError } from "../storage/repository";
import {
  createGroup, deleteGroup, addToBase, removeFromBase, ensureColors, newId, addReference, updateReference, removeReference, setRevealMode, moveElementsToGroup, removeElementsFromGroup, updateGroup, reorderGroups,
  validateUrl, type ElementKey, type GroupPatch, type Meta, type Presentation,
} from "../model/presentation";
import { remapKey, remapKeys } from "../model/reconcile";

const signature = (source: string, meta: Meta) => JSON.stringify([source, meta]);

interface SetupState {
  status: "idle" | "loading" | "ready" | "error";
  loadError: string | null;
  name: string;
  source: string;
  meta: Meta | null;
  lastModified: number;
  saved: string;
  selection: Set<ElementKey>;
  /** The group being edited. Its elements get a tinted background in the diagram. */
  activeGroupId: string | null;
  saveError: string | null;
  /** Set when the files changed on disk since they were loaded; the page offers overwrite or reload. */
  conflict: boolean;
  /** Set when the files were deleted from the library folder while open; the page offers to recreate them. */
  missing: boolean;
  /** Step shown by the preview, or null when editing (everything visible). */
  previewStep: number | null;

  load(name: string): Promise<void>;
  isDirty(): boolean;
  setSource(s: string): void;
  /** Swaps in a new SVG and renames the groups' elements by `map` (old key to new key). Unmapped keys stay and become orphans. */
  replaceDiagram(source: string, map: ReadonlyMap<ElementKey, ElementKey>): void;
  select(keys: Iterable<ElementKey>): void;
  /** `keepPreview` changes the active group without changing the step on screen. */
  setActive(groupId: string | null, keepPreview?: boolean): void;
  toggle(key: ElementKey): void;
  addGroup(name: string, keys: ElementKey[]): void;
  /** Adds several groups at once (draft groups); the last one becomes active. */
  addGroups(groups: { name: string; elements: ElementKey[] }[]): void;
  addToGroup(groupId: string, keys: ElementKey[]): void;
  removeFromGroup(groupId: string, keys: ElementKey[]): void;
  /** Marks elements as always visible (SVG presentations): they leave their groups and show from step 0. */
  markBase(keys: ElementKey[]): void;
  unmarkBase(keys: ElementKey[]): void;
  removeGroup(groupId: string): void;
  editGroup(groupId: string, patch: GroupPatch): void;
  moveGroup(from: number, to: number): void;
  remap(oldKey: ElementKey, newKey: ElementKey): void;
  setPreview(step: number | null): void;
  /** Returns an error message, or null on success. */
  addRef(label: string, url: string): string | null;
  editRef(id: string, patch: { label?: string; url?: string }): void;
  deleteRef(id: string): void;
  setMode(mode: Meta["defaultRevealMode"]): void;
  save(opts?: { overwrite?: boolean }): Promise<boolean>;
  /** Writes the files again after they were deleted outside the app. */
  recreate(): Promise<boolean>;
  reset(): void;
}

const initial = {
  status: "idle" as const, loadError: null, name: "", source: "", meta: null, lastModified: 0, saved: "",
  selection: new Set<ElementKey>(), activeGroupId: null as string | null, saveError: null, conflict: false, missing: false, previewStep: null as number | null,
};

export const useSetup = create<SetupState>((set, get) => {
  const edit = (f: (m: Meta) => Meta) => {
    const { meta } = get();
    if (meta) set({ meta: f(meta) });
  };
  return {
    ...initial,

    async load(name) {
      set({ ...initial, status: "loading", name });
      const repo = useLibrary.getState().repo;
      if (!repo) return set({ status: "error", loadError: "The library folder is not connected." });
      try {
        const { presentation, lastModified } = await repo.get(name);
        const meta = ensureColors(presentation.meta); // files from before group colors were stored
        set({
          status: "ready", name: presentation.name, source: presentation.source, meta,
          lastModified, saved: signature(presentation.source, meta),
        });
      } catch (e) {
        set({ status: "error", loadError: e instanceof Error ? e.message : String(e) });
      }
    },

    isDirty() {
      const { status, source, meta, saved } = get();
      return status === "ready" && meta !== null && signature(source, meta) !== saved;
    },

    setSource: (source) => set({ source }),
    replaceDiagram(source, map) {
      const { meta } = get();
      if (meta) set({ source, meta: remapKeys(meta, map), selection: new Set(), previewStep: null });
    },
    select: (keys) => set({ selection: new Set(keys) }),
    // Choosing a group to edit shows the diagram built up to that group's step. Choosing nothing shows it all.
    setActive(groupId, keepPreview = false) {
      if (keepPreview) return set({ activeGroupId: groupId });
      const at = get().meta?.groups.findIndex((g) => g.id === groupId) ?? -1;
      set({ activeGroupId: groupId, previewStep: at >= 0 ? at + 1 : null });
    },
    toggle: (key) => {
      const next = new Set(get().selection);
      if (!next.delete(key)) next.add(key);
      set({ selection: next });
    },

    addGroup(name, keys) {
      const id = newId();
      edit((m) => createGroup(m, name, keys, id));
      // a new group opens in the editor, but the whole diagram stays on screen so the elements still to be grouped can be picked
      set({ selection: new Set(), activeGroupId: id, previewStep: null });
    },
    addGroups(groups) {
      if (!groups.length) return;
      edit((m) => groups.reduce((acc, g) => createGroup(acc, g.name.slice(0, 80), g.elements), m));
      set({ selection: new Set(), previewStep: null });
    },
    addToGroup(groupId, keys) {
      edit((m) => moveElementsToGroup(m, groupId, keys));
      set({ selection: new Set() });
    },
    removeFromGroup: (groupId, keys) => edit((m) => removeElementsFromGroup(m, groupId, keys)),
    markBase(keys) {
      edit((m) => addToBase(m, keys));
      set({ selection: new Set() });
    },
    unmarkBase: (keys) => edit((m) => removeFromBase(m, keys)),
    removeGroup(groupId) {
      edit((m) => deleteGroup(m, groupId));
      set({ previewStep: null, ...(get().activeGroupId === groupId ? { activeGroupId: null } : {}) });
    },
    editGroup: (groupId, patch) => edit((m) => updateGroup(m, groupId, patch)),
    moveGroup(from, to) {
      edit((m) => reorderGroups(m, from, to));
      // the step on screen follows the group being edited to its new place
      const { meta, activeGroupId, previewStep } = get();
      if (previewStep !== null && activeGroupId) {
        const at = meta?.groups.findIndex((g) => g.id === activeGroupId) ?? -1;
        set({ previewStep: at >= 0 ? at + 1 : null });
      }
    },
    remap: (oldKey, newKey) => edit((m) => remapKey(m, oldKey, newKey)),
    // previewing a step also selects that step's group, so its narration is on screen while you check the build-up
    setPreview: (step) => {
      const { meta } = get();
      const group = step !== null && step >= 1 ? meta?.groups[step - 1] : undefined;
      set({ previewStep: step, ...(group ? { activeGroupId: group.id } : {}) });
    },
    addRef(label, url) {
      const { meta } = get();
      if (!meta) return "Nothing is open.";
      const next = addReference(meta, label, url);
      if (!next) return validateUrl(url);
      set({ meta: next });
      return null;
    },
    editRef: (id, patch) => edit((m) => updateReference(m, id, patch)),
    deleteRef: (id) => edit((m) => removeReference(m, id)),
    setMode: (mode) => edit((m) => setRevealMode(m, mode)),

    async save({ overwrite = false } = {}) {
      const { name, source, meta, lastModified } = get();
      const repo = useLibrary.getState().repo;
      if (!repo || !meta) return false;
      const p: Presentation = { name, source, meta };
      try {
        const expected = overwrite ? (await repo.get(name).catch(() => ({ lastModified }))).lastModified : lastModified;
        const t = await repo.save(p, expected);
        set({ lastModified: t, saved: signature(source, meta), saveError: null, conflict: false });
        void useLibrary.getState().refresh();
        return true;
      } catch (e) {
        if (e instanceof LibraryError && e.code === "conflict") set({ conflict: true, saveError: null });
        else if (e instanceof LibraryError && e.code === "not-found") set({ missing: true, saveError: null });
        else set({ saveError: e instanceof Error ? e.message : String(e) });
        return false;
      }
    },

    async recreate() {
      const { name, source, meta } = get();
      const repo = useLibrary.getState().repo;
      if (!repo || !meta) return false;
      try {
        const t = await repo.create({ name, source, meta });
        set({ lastModified: t, saved: signature(source, meta), saveError: null, missing: false });
        void useLibrary.getState().refresh();
        return true;
      } catch (e) {
        set({ missing: false, saveError: e instanceof Error ? e.message : String(e) });
        return false;
      }
    },

    reset: () => set({ ...initial, selection: new Set() }),
  };
});
