import { z } from "zod";
import { MAX_ZOOM, MIN_ZOOM } from "./view";

/** "n:A" node, "e:L_A_B_0" edge (Mermaid data-id), "s:S1" subgraph. */
export type ElementKey = string;

/** Labels are one line of text, so they are kept short. */
export const MAX_LABEL = 60;

export const GroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  notes: z.string(),
  elements: z.array(z.string()),
  /** Optional text shown next to the group on the diagram while it is the active group. */
  label: z.string().max(MAX_LABEL).optional(),
  /** Whether the label is shown in the presentation. Absent means yes; it is only written when it is false. */
  showLabel: z.boolean().optional(),
  /** Where a hand-placed label's centre is, relative to the centre of the group's box, in diagram units. Absent means automatic placement. */
  labelOffset: z.object({ dx: z.number().finite().min(-5000).max(5000), dy: z.number().finite().min(-5000).max(5000) }).optional(),
  /** Display color (#rrggbb), stable when groups are reordered. Absent in files written before it existed. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

/** Colors offered to groups, in the order they are handed out. */
export const GROUP_PALETTE = ["#2563eb", "#d97706", "#059669", "#db2777", "#7c3aed", "#0891b2", "#dc2626", "#65a30d", "#9333ea", "#475569"];
/** Returns an error message, or null if `url` is an absolute http(s) URL. */
export function validateUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? null : "Only http and https links are allowed.";
  } catch {
    return "Enter a full URL such as https://example.com.";
  }
}

export const ReferenceSchema = z.object({
  id: z.string(),
  label: z.string(),
  url: z.string().refine((u) => validateUrl(u) === null, "Only http and https links are allowed."),
});
export const MetaSchema = z.object({
  formatVersion: z.literal(1),
  diagramType: z.enum(["flowchart", "svg"]),
  /** The format of the diagram file: Mermaid text (`.mmd`, the default when absent) or an SVG (`.svg`). Written only for SVG. */
  source: z.enum(["mermaid", "svg"]).optional(),
  /** Elements that are always visible, from step 0 (an SVG's title or background, say). Not in any group, so they never block playback. */
  base: z.array(z.string()).optional(),
  defaultRevealMode: z.enum(["animated", "instant"]),
  /** The zoom the presentation window opens at (1 is 100%). Absent means 100%. */
  zoom: z.number().min(MIN_ZOOM).max(MAX_ZOOM).optional(),
  /** Nodes the presenter moved in the control screen's audience view, valid for one layout (E5-S13). */
  positions: z
    .object({
      layout: z.enum(["written", "vertical", "horizontal"]),
      offsets: z.record(z.string(), z.object({ dx: z.number().min(-1e5).max(1e5), dy: z.number().min(-1e5).max(1e5) })),
    })
    .optional(),
  groups: z.array(GroupSchema),
  references: z.array(ReferenceSchema),
});

export type Group = z.infer<typeof GroupSchema>;
export type Reference = z.infer<typeof ReferenceSchema>;
export type Meta = z.infer<typeof MetaSchema>;

export interface Presentation {
  name: string;
  source: string;
  meta: Meta;
}

export type SourceKind = "mermaid" | "svg";
export const sourceKind = (meta: Pick<Meta, "source">): SourceKind => meta.source ?? "mermaid";

/** Metadata for a new SVG presentation. */
export const emptySvgMeta = (): Meta => ({ ...emptyMeta(), diagramType: "svg", source: "svg" });

export const emptyMeta = (): Meta => ({
  formatVersion: 1,
  diagramType: "flowchart",
  defaultRevealMode: "animated",
  groups: [],
  references: [],
});

/** Parses the contents of a <name>.json file. Throws on invalid data or unknown version. */
export function parseMeta(json: string): Meta {
  return MetaSchema.parse(JSON.parse(json));
}

const NAME_RE = /^[A-Za-z0-9_-][A-Za-z0-9 _.-]{0,99}$/;

/** Library names become file base names. Returns an error message or null. */
export function validateName(name: string): string | null {
  if (!NAME_RE.test(name)) {
    return "Use letters, digits, space, - _ . (up to 100 characters, not starting with space or dot).";
  }
  if (name.endsWith(".") || name.endsWith(" ")) return "Name must not end with a space or dot.";
  return null;
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ---- group operations (pure, immutable) ----

let counter = 0;
export const newId = () => `g${Date.now().toString(36)}${(counter++).toString(36)}`;

/** The first palette color no group uses; once all are taken, colors repeat in palette order. */
export function nextColor(groups: readonly Group[]): string {
  const used = new Set(groups.map((g) => g.color));
  return GROUP_PALETTE.find((c) => !used.has(c)) ?? GROUP_PALETTE[groups.length % GROUP_PALETTE.length];
}

/** Gives every group a color, keeping the ones it already has. Used when loading files from before colors were stored. */
export function ensureColors(meta: Meta): Meta {
  if (meta.groups.every((g) => g.color)) return meta;
  const groups: Group[] = [];
  for (const g of meta.groups) groups.push(g.color ? g : { ...g, color: nextColor([...groups, ...meta.groups.filter((x) => x.color)]) });
  return { ...meta, groups };
}

export function createGroup(meta: Meta, name: string, elements: ElementKey[], id = newId()): Meta {
  const stripped = removeFromGroups(meta.groups, new Set(elements));
  return withBase({ ...meta, groups: [...stripped, { id, name, notes: "", elements: [...new Set(elements)], color: nextColor(stripped) }] }, without(meta.base, elements));
}

const without = (base: readonly ElementKey[] | undefined, keys: readonly ElementKey[]) => (base ?? []).filter((k) => !keys.includes(k));

/** Sets the always-visible list; an empty list is removed rather than stored. */
function withBase(meta: Meta, base: ElementKey[]): Meta {
  const next = { ...meta };
  if (base.length) next.base = base;
  else delete next.base;
  return next;
}

/** Marks elements as always visible, taking them out of their groups (an element is in a group or in the base, not both). */
export function addToBase(meta: Meta, elements: ElementKey[]): Meta {
  const moving = new Set(elements);
  return withBase({ ...meta, groups: removeFromGroups(meta.groups, moving) }, [...new Set([...(meta.base ?? []), ...elements])]);
}

export const removeFromBase = (meta: Meta, elements: ElementKey[]): Meta => withBase(meta, without(meta.base, elements));

/** Moves elements into an existing group; an element belongs to at most one group. */
export function moveElementsToGroup(meta: Meta, groupId: string, elements: ElementKey[]): Meta {
  const moving = new Set(elements);
  const groups = removeFromGroups(meta.groups, moving).map((g) =>
    g.id === groupId ? { ...g, elements: [...g.elements, ...moving] } : g,
  );
  return withBase({ ...meta, groups }, without(meta.base, elements));
}

export function removeElementsFromGroup(meta: Meta, groupId: string, elements: ElementKey[]): Meta {
  const rm = new Set(elements);
  return {
    ...meta,
    groups: meta.groups.map((g) =>
      g.id === groupId ? { ...g, elements: g.elements.filter((e) => !rm.has(e)) } : g,
    ),
  };
}

export const deleteGroup = (meta: Meta, groupId: string): Meta => ({
  ...meta,
  groups: meta.groups.filter((g) => g.id !== groupId),
});

/** The name to show for a group: its own, or "Group N" when it has none. */
export const displayName = (g: Pick<Group, "name">, index: number) => g.name.trim() || `Group ${index + 1}`;

/** True when a group's label should be shown in the presentation: it has text and has not been switched off. */
export const labelVisible = (g: Pick<Group, "label" | "showLabel">) => !!g.label?.trim() && g.showLabel !== false;

export interface GroupPatch {
  name?: string;
  notes?: string;
  label?: string;
  showLabel?: boolean;
  /** An offset to place the label by hand, or null to go back to automatic placement. */
  labelOffset?: { dx: number; dy: number } | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Edits a group. A label is one line (line breaks become spaces) and is cut to `MAX_LABEL`; an empty label is
 * removed rather than stored. `showLabel` is only stored when it is false, and `labelOffset` when set.
 */
export function updateGroup(meta: Meta, groupId: string, patch: GroupPatch): Meta {
  return {
    ...meta,
    groups: meta.groups.map((g) => {
      if (g.id !== groupId) return g;
      const { label, showLabel, labelOffset, ...plain } = patch;
      const next: Group = { ...g, ...plain };
      if (label !== undefined) {
        const one = label.replace(/[\r\n]+/g, " ").slice(0, MAX_LABEL);
        if (one.trim() === "") delete next.label;
        else next.label = one;
      }
      if (showLabel !== undefined) {
        if (showLabel) delete next.showLabel;
        else next.showLabel = false;
      }
      if (labelOffset !== undefined) {
        if (labelOffset === null) delete next.labelOffset;
        else next.labelOffset = { dx: round1(Math.max(-5000, Math.min(5000, labelOffset.dx))), dy: round1(Math.max(-5000, Math.min(5000, labelOffset.dy))) };
      }
      return next;
    }),
  };
}

export function reorderGroups(meta: Meta, from: number, to: number): Meta {
  if (from === to || from < 0 || to < 0 || from >= meta.groups.length || to >= meta.groups.length) return meta;
  const groups = [...meta.groups];
  const [g] = groups.splice(from, 1);
  groups.splice(to, 0, g);
  return { ...meta, groups };
}

function removeFromGroups(groups: Group[], keys: Set<ElementKey>): Group[] {
  return groups.map((g) => ({ ...g, elements: g.elements.filter((e) => !keys.has(e)) }));
}

// ---- references and settings ----

/** Adds an external link. An empty label defaults to the URL's host. Returns `null` if the URL is invalid. */
export function addReference(meta: Meta, label: string, url: string, id = newId()): Meta | null {
  if (validateUrl(url)) return null;
  const clean = url.trim();
  return { ...meta, references: [...meta.references, { id, label: label.trim() || new URL(clean).host, url: clean }] };
}

export function updateReference(meta: Meta, id: string, patch: Partial<Pick<Reference, "label" | "url">>): Meta {
  if (patch.url !== undefined && validateUrl(patch.url)) return meta;
  return {
    ...meta,
    references: meta.references.map((r) => (r.id === id ? { ...r, ...patch, url: patch.url?.trim() ?? r.url } : r)),
  };
}

export const removeReference = (meta: Meta, id: string): Meta => ({
  ...meta,
  references: meta.references.filter((r) => r.id !== id),
});

export const setRevealMode = (meta: Meta, mode: Meta["defaultRevealMode"]): Meta => ({ ...meta, defaultRevealMode: mode });

/** A zoom as it is stored: kept within the allowed range and rounded to a thousandth. */
export const roundZoom = (z: number) => Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(z) ? z : 1)) * 1000) / 1000;

/** Sets or, with `undefined`, removes the saved zoom. */
export function setSavedZoom(meta: Meta, zoom: number | undefined): Meta {
  const next = { ...meta };
  if (zoom === undefined) delete next.zoom;
  else next.zoom = roundZoom(zoom);
  return next;
}

/** Sets or, with `undefined` or no offsets, removes the saved node positions. Offsets are rounded to a tenth of a unit. */
export function setSavedPositions(meta: Meta, positions: Meta["positions"] | undefined): Meta {
  const next = { ...meta };
  const keys = positions ? Object.keys(positions.offsets) : [];
  if (!positions || keys.length === 0) delete next.positions;
  else {
    const r = (n: number) => Math.round(n * 10) / 10;
    next.positions = {
      layout: positions.layout,
      offsets: Object.fromEntries(keys.map((k) => [k, { dx: r(positions.offsets[k].dx), dy: r(positions.offsets[k].dy) }])),
    };
  }
  return next;
}
