import { z } from "zod";
import { MAX_ZOOM, MIN_ZOOM } from "./view";
import { SubNodeSchema, addNodeEffect, allElements, findNode, moveItem, moveNodeEffect, removeEffectsTargeting, removeItem, removeNodeEffect, treeProblem, updateNodeEffect } from "./tree";
import { StyleNameSchema, STYLE_NONE } from "./style/resolve";
import { EffectSchema, MAX_EFFECTS_PER_GROUP, MAX_PROPS, PropSchema, type Effect, type Prop } from "./effects";

/** "n:A" node, "e:L_A_B_0" edge (Mermaid data-id), "s:S1" subgraph. */
export type ElementKey = string;

/** Labels are one line of text, so they are kept short. */
export const MAX_LABEL = 60;

/** How a page comes in. One for now; more can be added without a format change. */
export const PAGE_EFFECTS = ["fade"] as const;
/**
 * How a page goes out (Phase 42), set on the page being left: it `fade`s away as the next page fades in, or it shrinks to a small,
 * clickable `thumbnail` in a corner that the presenter can bring back up.
 */
export const OUT_EFFECTS = ["fade", "thumbnail", "fly"] as const;
export const THUMB_CORNERS = ["tl", "tr", "bl", "br"] as const;
export type ThumbCorner = (typeof THUMB_CORNERS)[number];
export const MIN_THUMB_SIZE = 0.1;
export const MAX_THUMB_SIZE = 0.5;
export const DEFAULT_THUMB_SIZE = 0.22;
export const DEFAULT_THUMB_CORNER: ThumbCorner = "br";
export const MIN_PAGE_FADE = 0.1;
export const MAX_PAGE_FADE = 3;
export const DEFAULT_PAGE_FADE = 0.6;

/** What happens to a page when it is left. The corner (default bottom right) and `size` (a fraction of the window width, default 0.22) are for the thumbnail. */
export const TransitionOutSchema = z.object({
  effect: z.enum(OUT_EFFECTS),
  corner: z.enum(THUMB_CORNERS).optional(),
  size: z.number().min(MIN_THUMB_SIZE).max(MAX_THUMB_SIZE).optional(),
});
export type TransitionOut = z.infer<typeof TransitionOutSchema>;

export const PageRefSchema = z.object({
  /** Library name of the presentation shown (its base file name). */
  name: z.string().refine((n) => validateName(n) === null, "Not a valid presentation name."),
  effect: z.enum(PAGE_EFFECTS).default("fade"),
  /** Seconds the change takes; ignored in Instant reveal mode. */
  duration: z.number().min(MIN_PAGE_FADE).max(MAX_PAGE_FADE).optional(),
  /** How this page goes out when the flow moves on from it. Absent means fade. */
  out: TransitionOutSchema.optional(),
});
export type PageRef = z.infer<typeof PageRefSchema>;

export const MAX_FOOTNOTE = 200;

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
  /** What happens when this group's step is reached (Phase 24): typed text, a popping image, hiding something. Absent means none. */
  effects: z.array(EffectSchema).max(MAX_EFFECTS_PER_GROUP).optional(),
  /** Ids of the props this group owns: they appear with the group (Phase 28). A prop that nothing owns is always visible. */
  props: z.array(z.string()).optional(),
  /** One line shown at the bottom of the presentation window while this step is current (Phase 66); the presenter can switch footnotes off. Absent means none. */
  footnote: z.string().max(MAX_FOOTNOTE).optional(),
  /** Subgroups (Phase 28), a tree up to four numbers deep. Absent means none. */
  children: z.array(SubNodeSchema).optional(),
  /** A page group (Phase 41): instead of elements it shows another presentation, fading the previous page out. */
  page: PageRefSchema.optional(),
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
/**
 * What the traffic in the depth view means (Phase 48). Keyed by element: on a connector (`e:...`) `load` (how many packets, 1 is the usual),
 * `speed` (1 is the usual; low is a slow link) and `errors` (the share of packets that fail on the way); on a node (`n:...`) `service`
 * (packets it can handle per second: more arriving than that and they wait in a pile in front of it) and `limit` (how long the pile can
 * get before packets are dropped). Anything absent is the plain default.
 */
export const TrafficSpecSchema = z.object({
  load: z.number().min(0.1).max(6).optional(),
  speed: z.number().min(0.1).max(6).optional(),
  errors: z.number().min(0).max(1).optional(),
  service: z.number().min(0.05).max(100).optional(),
  limit: z.number().int().min(1).max(60).optional(),
});
export type TrafficSpec = z.infer<typeof TrafficSpecSchema>;
export const MAX_TRAFFIC_KEYS = 400;

export const SLIDE_TRANSITIONS = ["morph", "none"] as const;
export const DEFAULT_MORPH_SECONDS = 0.8;
export const SlideTransitionSchema = z.object({
  effect: z.enum(SLIDE_TRANSITIONS),
  /** How long it takes. Absent means `DEFAULT_MORPH_SECONDS`. */
  seconds: z.number().min(0.2).max(3).optional(),
});
export type SlideTransition = z.infer<typeof SlideTransitionSchema>;

/** The control screen's settings that can be saved with a presentation, so it is presented the same way every time. The zoom is `Meta.zoom`, the moved nodes `Meta.positions`. */
export const PresenterStateSchema = z.object({
  layout: z.enum(["written", "vertical", "horizontal"]).optional(),
  glow: z.boolean().optional(),
  depth: z.boolean().optional(),
  packets: z.boolean().optional(),
  footnotes: z.boolean().optional(),
  transparent: z.boolean().optional(),
  /** Slide transitions on (true) or off. */
  transitions: z.boolean().optional(),
  autoHighlight: z.boolean().optional(),
  autoArrows: z.boolean().optional(),
  pen: z.object({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/), width: z.number().min(1).max(40) }).optional(),
});
export type PresenterState = z.infer<typeof PresenterStateSchema>;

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
  /** The colour palette this slide was made with (Phase 68): `dp validate` notes colours outside it. Absent means unchecked. */
  palette: z.string().max(24).optional(),
  /** The presenter's settings to start with (Phase 67): saved with "Save state", applied when the control screen opens. Absent means the presenter's own remembered settings. */
  state: PresenterStateSchema.optional(),
  /** Nodes the presenter moved in the control screen's audience view, valid for one layout (E5-S13). */
  positions: z
    .object({
      layout: z.enum(["written", "vertical", "horizontal"]),
      offsets: z.record(z.string(), z.object({ dx: z.number().min(-1e5).max(1e5), dy: z.number().min(-1e5).max(1e5) })),
    })
    .optional(),
  /** How this presentation goes out when it is the host of a flow and the flow moves on to a page (Phase 42). Absent means fade. A page's own setting is on its page group. */
  transitionOut: TransitionOutSchema.optional(),
  /** How this slide comes in from the slide before it (Phase 65). `morph` glides what both slides share and fades the rest; absent (or `none`) is a plain cut. The presenter can switch every slide transition off. */
  transition: SlideTransitionSchema.optional(),
  /** A walkthrough slide (Phase 75): the instructor leaves the slides to show something live (a notebook, a tool). The presenter screen and the slide list mark it, and it looks different from a regular slide. Written only when true. */
  walkthrough: z.literal(true).optional(),
  /** What the packets in the depth view stand for (Phase 48). Absent means plain traffic everywhere. */
  traffic: z.record(z.string().max(120), TrafficSpecSchema).refine((t) => Object.keys(t).length <= MAX_TRAFFIC_KEYS, "Too many traffic entries.").optional(),
  /** Text and images the author put on the canvas (Phase 24). Absent means none. */
  props: z.array(PropSchema).max(MAX_PROPS).optional(),
  /** The diagram style for this slide (Phase 50.5): a style name, or `none` for plain Mermaid. Absent means the presentation's. */
  style: StyleNameSchema.or(z.literal(STYLE_NONE)).optional(),
  /** The template this slide was made from (Phase 51), and how many of each thing it can add were added. Absent for a slide that did not start from a template. */
  template: z.object({ name: z.string().min(1).max(100), added: z.record(z.string(), z.number().int().min(0).max(100)).optional() }).optional(),
  /** Keywords for finding the slide in the project's search (Phase 49). Absent means none. */
  tags: z.array(z.string().max(40)).max(30).optional(),
  groups: z.array(GroupSchema),
  references: z.array(ReferenceSchema),
}).superRefine((m, ctx) => {
  m.groups.forEach((g, i) => {
    if (g.page && (g.elements.length || g.children?.length || g.props?.length || g.effects?.length)) {
      ctx.addIssue({ code: "custom", path: ["groups", i], message: "A page group holds a page, not elements, subgroups, props or effects." });
    }
  });
  const problem = treeProblem(m.groups);
  if (problem) ctx.addIssue({ code: "custom", path: ["groups"], message: problem });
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
  return MetaSchema.parse(migrateMeta(JSON.parse(json)));
}

/**
 * Files written while the thumbnail was set on the page being entered (`page.effect: "thumbnail"` with `corner` and `thumbSize`) become
 * a transition out on the stage before it: the previous page group's `page.out`, or the host's `transitionOut` (Phase 42).
 * Anything else is returned as it is.
 */
export function migrateMeta(raw: unknown): unknown {
  const m = raw as { groups?: { page?: Record<string, unknown> }[]; transitionOut?: unknown } | null;
  if (!m || !Array.isArray(m.groups) || !m.groups.some((g) => g?.page?.effect === "thumbnail")) return raw;
  const next = { ...m, groups: m.groups.map((g) => (g?.page ? { ...g, page: { ...g.page } } : g)) };
  next.groups.forEach((g, i) => {
    const page = g?.page;
    if (!page || page.effect !== "thumbnail") return;
    const out: Record<string, unknown> = { effect: "thumbnail" };
    if (page.corner !== undefined) out.corner = page.corner;
    if (page.thumbSize !== undefined) out.size = page.thumbSize;
    page.effect = "fade";
    delete page.corner;
    delete page.thumbSize;
    const before = next.groups[i - 1]?.page;
    if (before) before.out = out;
    else next.transitionOut = out;
  });
  return next;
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

/** Moves elements into a group or a subgroup (a plain subgroup, or a group; an effect subgroup refuses elements). */
export function moveElementsToNode(meta: Meta, nodeId: string, elements: ElementKey[]): Meta {
  const f = findNode(meta, nodeId);
  if (!f) return meta;
  if (!f.parent) return moveElementsToGroup(meta, nodeId, elements);
  if (f.node.kind === "effects") return meta;
  let next = meta;
  for (const key of new Set(elements)) next = moveItem(next, { t: "element", key }, nodeId);
  return withBase(next, without(meta.base, elements));
}

/** Takes elements out of a group, wherever in its subgroups they are. */
export function removeElementsFromGroup(meta: Meta, groupId: string, elements: ElementKey[]): Meta {
  const target = meta.groups.find((g) => g.id === groupId);
  if (!target) return meta;
  const mine = new Set(allElements(target));
  let next = meta;
  for (const key of elements) if (mine.has(key)) next = removeItem(next, { t: "element", key });
  // removeItem strips every group; only the named group held them, so nothing else changes
  return next;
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
  /** The footnote; an empty one is removed. */
  footnote?: string;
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
      const { label, showLabel, labelOffset, footnote, ...plain } = patch;
      const next: Group = { ...g, ...plain };
      if (footnote !== undefined) { const f = footnote.replace(/[\r\n]+/g, " ").slice(0, MAX_FOOTNOTE); if (f.trim()) next.footnote = f; else delete next.footnote; }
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
  let meta = { groups } as { groups: Group[] };
  for (const key of keys) meta = removeItem(meta, { t: "element", key });
  return meta.groups;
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

/** Sets a slide's own diagram style (a name, or `none`), or removes it so the slide follows its presentation. */
export const setSlideStyle = (meta: Meta, style: string | undefined): Meta => {
  const { style: _old, ...rest } = meta;
  return style === undefined ? rest : { ...rest, style };
};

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

/** Sets or, with `undefined`, removes the saved presenter state. */
export function setSavedState(meta: Meta, state: PresenterState | undefined): Meta {
  const next = { ...meta };
  if (state === undefined) delete next.state;
  else next.state = PresenterStateSchema.parse(state);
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


// ---- props and effects (Phase 25; pure, immutable) ----

export const newPropId = () => `pr${Date.now().toString(36)}${(counter++).toString(36)}`;
export const newEffectId = () => `fx${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Keeps the file tidy: an empty `props` or `effects` is removed rather than stored. */
function tidy(meta: Meta): Meta {
  const next: Meta = { ...meta, groups: meta.groups.map((g) => (g.effects && g.effects.length === 0 ? omitEffects(g) : g)) };
  if (next.props && next.props.length === 0) delete next.props;
  return next;
}
const omitEffects = (g: Group): Group => {
  const { effects: _drop, ...rest } = g;
  void _drop;
  return rest;
};

/** Adds a prop. Past the cap it is not added. */
export function addProp(meta: Meta, prop: Prop): Meta {
  const props = meta.props ?? [];
  if (props.length >= MAX_PROPS || props.some((p) => p.id === prop.id)) return meta;
  return { ...meta, props: [...props, prop] };
}

/** Changes fields of a prop (never its id or kind). */
export function updateProp(meta: Meta, id: string, patch: Record<string, unknown>): Meta {
  const { id: _i, kind: _k, ...fields } = patch;
  void _i; void _k;
  return { ...meta, props: (meta.props ?? []).map((p) => (p.id === id ? ({ ...p, ...fields } as Prop) : p)) };
}

/** Removes a prop, wherever it is owned, and every effect that targeted it, so nothing is left pointing at it. */
export function removeProp(meta: Meta, id: string): Meta {
  return tidy(removeEffectsTargeting(removeItem({ ...meta, props: (meta.props ?? []).filter((p) => p.id !== id) }, { t: "prop", id }), id));
}

/** Effect operations take the id of the node that holds the effects: a group or an effect subgroup (Phase 29). */
export const addEffect = (meta: Meta, nodeId: string, effect: Effect): Meta => addNodeEffect(meta, nodeId, effect);
export const updateEffect = (meta: Meta, nodeId: string, effectId: string, patch: Partial<Omit<Effect, "id">>): Meta => updateNodeEffect(meta, nodeId, effectId, patch);
export const removeEffect = (meta: Meta, nodeId: string, effectId: string): Meta => tidy(removeNodeEffect(meta, nodeId, effectId));

/** Moves an effect within its node; effects apply in list order, so this changes what the node does. */
export const moveEffect = (meta: Meta, nodeId: string, from: number, to: number): Meta => moveNodeEffect(meta, nodeId, from, to);

/** Deleting a group also takes its effects with it (they are part of it), and nothing else needs changing. */
