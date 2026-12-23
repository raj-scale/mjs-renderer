import { extendSlide, growSvg } from "../model/extend";
import type { Extension } from "../model/template";
import { insertPageGroup, setHostOut, updatePage } from "../model/flow";
import type { TransitionOut } from "../model/presentation";
import { DEFAULT_HAND, makeHandwriting, restyleHandwriting, type HandSpec } from "../model/handwriting";
import { create } from "zustand";
import { useLibrary } from "../storage/library";
import { LibraryError } from "../storage/repository";
import {
  createGroup, deleteGroup, moveElementsToNode, newId as newNodeId, addProp, updateProp, removeProp, addEffect, updateEffect, removeEffect, moveEffect, addToBase, removeFromBase, ensureColors, newId, newPropId, addReference, updateReference, removeReference, setRevealMode, setSlideStyle, removeElementsFromGroup, updateGroup, reorderGroups,
  validateUrl, type ElementKey, type GroupPatch, type Meta, type Presentation,
} from "../model/presentation";
import { DEFAULT_PEN_SPEED, MAX_STROKES, makesPropAppear, type Effect, type Prop, type Reveal } from "../model/effects";
import { makeDrawing, type RawStroke } from "../model/drawingProp";
import { PEN_COLORS, type Point } from "../model/drawing";
import { addSubgroup, deleteNode, findNode, locate, moveItem, removeItem, moveNode, moveSubtree, renameNode, setNodeTiming, type NodeKind, type Ref } from "../model/tree";
import { remapKey, remapKeys } from "../model/reconcile";

const signature = (source: string, meta: Meta) => JSON.stringify([source, meta]);

export interface Sketch {
  color: string;
  /** In diagram units. */
  width: number;
  strokes: RawStroke[];
  appendTo: string | null;
}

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
  /** The group or subgroup being edited (Phase 29); its group is `activeGroupId`. */
  activeNodeId: string | null;
  saveError: string | null;
  /** Set when the files changed on disk since they were loaded; the page offers overwrite or reload. */
  conflict: boolean;
  /** Set when the files were deleted from the library folder while open; the page offers to recreate them. */
  missing: boolean;
  /** Step shown by the preview, or null when editing (everything visible). */
  previewStep: number | null;
  /** The prop selected on the canvas (Phase 25). */
  selectedProp: string | null;
  /** The drawing being made on the canvas (Phase 32), or null. `appendTo` is a drawing that the new strokes are added to. */
  sketch: Sketch | null;

  load(name: string): Promise<void>;
  isDirty(): boolean;
  setSource(s: string): void;
  selectProp(id: string | null): void;
  /** Starts drawing on the canvas; with `appendTo` the strokes are added to that drawing when finished. */
  startSketch(appendTo?: string): void;
  setSketchPen(pen: Partial<{ color: string; width: number }>): void;
  addSketchStroke(points: Point[]): void;
  undoSketch(): void;
  clearSketch(): void;
  /** Turns the sketch into a drawing prop (or adds it to the drawing it was started on). A sketch with no strokes makes nothing. */
  finishSketch(): void;
  /** Throws the sketch away. */
  cancelSketch(): void;
  /** Adds a prop and selects it. */
  addProp(prop: Prop): void;
  patchProp(id: string, patch: Record<string, unknown>): void;
  /** Adds a handwritten-text prop with its top-left corner at a point and selects it (Phase 36). */
  addHandwriting(at: { x: number; y: number }, size?: number): void;
  /** Changes the text, size, font or color of a handwritten prop; its strokes are made again. */
  patchHand(id: string, patch: Partial<HandSpec> & { color?: string }): void;
  /**
   * Sets how a prop appears (Phase 34), null for the default. An explicit appearing effect of the same prop on the node that owns it
   * (an older file, or one added by hand) is removed, so a prop never has two ways of appearing.
   */
  setReveal(id: string, reveal: Reveal | null): void;
  /** Removes a prop and the effects that targeted it. */
  deleteProp(id: string): void;
  addEffect(groupId: string, effect: Effect): void;
  patchEffect(groupId: string, effectId: string, patch: Partial<Omit<Effect, "id">>): void;
  deleteEffect(groupId: string, effectId: string): void;
  moveEffect(groupId: string, from: number, to: number): void;
  /** Swaps in a new SVG and renames the groups' elements by `map` (old key to new key). Unmapped keys stay and become orphans. */
  replaceDiagram(source: string, map: ReadonlyMap<ElementKey, ElementKey>): void;
  select(keys: Iterable<ElementKey>): void;
  /** `keepPreview` changes the active group without changing the step on screen. */
  setActive(groupId: string | null, keepPreview?: boolean): void;
  /** Edits a group or a subgroup: the diagram follows to its group's step. */
  setActiveNode(nodeId: string | null, keepPreview?: boolean): void;
  addSubgroup(parentId: string, kind: NodeKind): void;
  renameNode(id: string, name: string): void;
  deleteNode(id: string): void;
  moveNode(id: string, dir: -1 | 1): void;
  moveItem(ref: Ref, toId: string, index?: number): void;
  /** Takes a prop out of its group or prop group; it is then on screen from the start (or when an effect shows it). */
  unassignProp(id: string): void;
  moveSubtree(id: string, toId: string): void;
  setNodeTiming(id: string, patch: { timing?: "with" | "after"; delay?: number }): void;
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
  /** Adds a page group (Phase 41) showing the library presentation `pageName`, at position `at` (the end by default); it becomes the active group. */
  addPageGroup(pageName: string, at?: number): void;
  /** How the host goes out when the flow moves on to a page (Phase 42); null for fade. */
  setHostOut(out: TransitionOut | null): void;
  setSlideTransition(t: { effect: "morph" | "none"; seconds?: number } | null): void;
  editPage(groupId: string, patch: Parameters<typeof updatePage>[2]): void;
  editGroup(groupId: string, patch: GroupPatch): void;
  moveGroup(from: number, to: number): void;
  remap(oldKey: ElementKey, newKey: ElementKey): void;
  setPreview(step: number | null): void;
  /** Returns an error message, or null on success. */
  addRef(label: string, url: string): string | null;
  editRef(id: string, patch: { label?: string; url?: string }): void;
  deleteRef(id: string): void;
  setMode(mode: Meta["defaultRevealMode"]): void;
  /** The slide's own diagram style: a name, `none`, or undefined to follow the presentation (Phase 50.6). */
  setStyle(style: string | undefined): void;
  /** Adds one more of what the slide's template can add (Phase 51): a stage, a row, a step. Returns what is in the way, or null when it was added. */
  extendTemplate(id: string, ext: Extension): string | null;
  save(opts?: { overwrite?: boolean }): Promise<boolean>;
  /** Writes the files again after they were deleted outside the app. */
  recreate(): Promise<boolean>;
  reset(): void;
}

const initial = {
  status: "idle" as const, loadError: null, name: "", source: "", meta: null, lastModified: 0, saved: "",
  selection: new Set<ElementKey>(), activeGroupId: null as string | null, activeNodeId: null as string | null, saveError: null, conflict: false, missing: false, previewStep: null as number | null, selectedProp: null as string | null, sketch: null as Sketch | null,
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
    selectProp: (id) => set({ selectedProp: id }),
    startSketch: (appendTo) => set((st) => ({ sketch: { color: st.sketch?.color ?? PEN_COLORS[0], width: st.sketch?.width ?? 3, strokes: [], appendTo: appendTo ?? null } })),
    setSketchPen: (pen) => set((st) => (st.sketch ? { sketch: { ...st.sketch, ...(pen.color ? { color: pen.color } : {}), ...(pen.width ? { width: Math.min(20, Math.max(1, pen.width)) } : {}) } } : {})),
    addSketchStroke(points) {
      const sk = get().sketch;
      if (!sk || points.length === 0) return;
      const existing = sk.appendTo ? (get().meta?.props?.find((p) => p.id === sk.appendTo && p.kind === "drawing") as { strokes: unknown[] } | undefined)?.strokes.length ?? 0 : 0;
      if (sk.strokes.length + existing >= MAX_STROKES) return;
      set({ sketch: { ...sk, strokes: [...sk.strokes, { color: sk.color, width: sk.width, points }] } });
    },
    undoSketch: () => set((st) => (st.sketch ? { sketch: { ...st.sketch, strokes: st.sketch.strokes.slice(0, -1) } } : {})),
    clearSketch: () => set((st) => (st.sketch ? { sketch: { ...st.sketch, strokes: [] } } : {})),
    cancelSketch: () => set({ sketch: null }),
    finishSketch() {
      const sk = get().sketch;
      if (!sk) return;
      set({ sketch: null });
      if (sk.strokes.length === 0) return;
      const old = sk.appendTo ? get().meta?.props?.find((p) => p.id === sk.appendTo) : undefined;
      if (old && old.kind === "drawing") {
        // the old strokes go back to diagram units (through the box they were shown in), the new ones join them, and the box is rebuilt
        const sx = old.w / old.vw, sy = old.h / old.vh;
        const before: RawStroke[] = old.strokes.map((s) => ({ color: s.color, width: s.width * sx, points: s.points.map(([x, y]) => [old.x + x * sx, old.y + y * sy] as Point) }));
        const d = makeDrawing(old.id, [...before, ...sk.strokes], old.alt);
        if (d) get().patchProp(old.id, { x: d.x, y: d.y, w: d.w, h: d.h, vw: d.vw, vh: d.vh, strokes: d.strokes });
        return;
      }
      const d = makeDrawing(newPropId(), sk.strokes);
      if (!d) return;
      // A new drawing is drawn by a pen where it appears; its Reveal style (Props tab) says otherwise.
      get().addProp({ ...d, reveal: { style: "pen", speed: DEFAULT_PEN_SPEED } });
    },
    addProp(prop) {
      // a new prop belongs to the group or effect subgroup being edited, so it appears with it; with none, it is always visible
      const at = get().activeNodeId;
      edit((m) => {
        const added = addProp(m, prop);
        return at ? moveItem(added, { t: "prop", id: prop.id }, at) : added;
      });
      set({ selectedProp: prop.id });
    },
    patchProp: (id, patch) => edit((m) => updateProp(m, id, patch)),
    addHandwriting(at, size) {
      const d = makeHandwriting(newPropId(), { ...DEFAULT_HAND, size: size ?? DEFAULT_HAND.size }, "#111827", at);
      if (!d) return;
      get().addProp(d);
      set({ selectedProp: d.id });
    },
    patchHand(id, patch) {
      const p = get().meta?.props?.find((q) => q.id === id);
      const next = p && p.kind === "drawing" ? restyleHandwriting(p, patch) : null;
      if (next) get().patchProp(id, next);
    },
    setReveal: (id, reveal) =>
      edit((m) => {
        let next = updateProp(m, id, { reveal: reveal ?? undefined });
        const owner = locate(next, { t: "prop", id }).owner;
        const node = owner ? findNode(next, owner[owner.length - 1])?.node : null;
        for (const e of node?.effects ?? []) if (e.target === id && makesPropAppear(e)) next = removeEffect(next, node!.id, e.id);
        return next;
      }),
    deleteProp(id) {
      edit((m) => removeProp(m, id));
      if (get().selectedProp === id) set({ selectedProp: null });
    },
    addEffect: (groupId, effect) => edit((m) => addEffect(m, groupId, effect)),
    patchEffect: (groupId, effectId, patch) => edit((m) => updateEffect(m, groupId, effectId, patch)),
    deleteEffect: (groupId, effectId) => edit((m) => removeEffect(m, groupId, effectId)),
    moveEffect: (groupId, from, to) => edit((m) => moveEffect(m, groupId, from, to)),
    replaceDiagram(source, map) {
      const { meta } = get();
      if (meta) set({ source, meta: remapKeys(meta, map), selection: new Set(), previewStep: null });
    },
    select: (keys) => set({ selection: new Set(keys) }),
    // Choosing a group to edit shows the diagram built up to that group's step. Choosing nothing shows it all.
    setActive(groupId, keepPreview = false) {
      if (keepPreview) return set({ activeGroupId: groupId, activeNodeId: groupId });
      const at = get().meta?.groups.findIndex((g) => g.id === groupId) ?? -1;
      set({ activeGroupId: groupId, activeNodeId: groupId, previewStep: at >= 0 ? at + 1 : null });
    },
    setActiveNode(nodeId, keepPreview = false) {
      const { meta } = get();
      const f = meta && nodeId ? findNode(meta, nodeId) : null;
      if (!f) return get().setActive(null, keepPreview);
      get().setActive(f.path[0], keepPreview);
      set({ activeNodeId: nodeId });
    },
    addSubgroup(parentId, kind) {
      const { meta } = get();
      if (!meta) return;
      const id = newNodeId();
      const count = (findNode(meta, parentId)?.node.children ?? []).filter((c) => c.kind === kind).length;
      edit((m) => addSubgroup(m, parentId, { id, name: kind === "effects" ? `Props ${count + 1}` : `Subgroup ${count + 1}`, kind }));
      if (get().meta && findNode(get().meta!, id)) set({ activeNodeId: id, activeGroupId: findNode(get().meta!, id)!.path[0] });
    },
    renameNode: (id, name) => edit((m) => renameNode(m, id, name.slice(0, 80))),
    deleteNode(id) {
      const parent = get().meta ? findNode(get().meta!, id)?.parent?.id ?? null : null;
      edit((m) => deleteNode(m, id));
      if (get().activeNodeId === id) set({ activeNodeId: parent });
    },
    moveNode: (id, dir) => edit((m) => moveNode(m, id, dir)),
    moveItem: (ref, toId, index) => edit((m) => moveItem(m, ref, toId, index)),
    unassignProp: (id) => edit((m) => removeItem(m, { t: "prop", id })),
    moveSubtree: (id, toId) => edit((m) => moveSubtree(m, id, toId)),
    setNodeTiming: (id, patch) => edit((m) => setNodeTiming(m, id, patch)),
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
      edit((m) => moveElementsToNode(m, groupId, keys)); // a group or a subgroup
      set({ selection: new Set() });
    },
    removeFromGroup: (groupId, keys) => edit((m) => removeElementsFromGroup(m, groupId, keys)),
    markBase(keys) {
      edit((m) => addToBase(m, keys));
      set({ selection: new Set() });
    },
    unmarkBase: (keys) => edit((m) => removeFromBase(m, keys)),
    addPageGroup(pageName, at) {
      const id = newId();
      edit((m) => insertPageGroup(m, pageName, at, id));
      set({ activeGroupId: id, previewStep: null });
    },
    editPage: (groupId, patch) => edit((m) => updatePage(m, groupId, patch)),
    setHostOut: (out) => edit((m) => setHostOut(m, out)),
    setSlideTransition: (tr) => edit((m) => { const { transition: _drop, ...rest } = m; return tr && tr.effect !== "none" ? { ...rest, transition: tr } : rest; }),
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
    setStyle: (style) => edit((m) => setSlideStyle(m, style)),
    extendTemplate(id, ext) {
      const { meta, source } = get();
      if (!meta) return "The slide is not open.";
      const r = extendSlide(meta, id, ext);
      if ("error" in r) return r.error;
      set({ meta: r.meta, ...(r.grow ? { source: growSvg(source, r.grow.axis, r.grow.by) } : {}) });
      get().setActive(r.groupId);
      set({ selectedProp: r.added[0] ?? null });
      return null;
    },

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
