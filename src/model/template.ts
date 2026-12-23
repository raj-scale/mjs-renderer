import { z } from "zod";
import { asList, asMap, asString, emitMap, parseYaml, type Emittable, type YamlMap, type YamlNode } from "./miniYaml";
import { normalizeTags } from "./project";
import type { Meta } from "./presentation";
import { EFFECT_TYPES, EffectSchema, PIN_CORNERS, SHAPE_FORMS, effectState, modifiedProp, type Effect, type Prop } from "./effects";

/**
 * Templates (Phase 52): a project keeps ready-made layouts in `templates/<name>/template.yaml`, with the template's images beside it. A template is a
 * canvas (size and background colour) and an ordered list of elements (text, boxes, circles, lines, images), and optionally groups that say
 * which elements appear together as a step. A slide made from a template has every element as a prop it can edit, delete and move.
 */

export const TEMPLATES_FOLDER = "templates";
export const TEMPLATE_FILE = "template.yaml";
export const TRANSPARENT = "transparent";

const num = z.coerce.number().finite();
const bool = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const MAX_ELEMENTS = 160;
const ASSET_RE = /^[A-Za-z0-9_-][A-Za-z0-9 _.-]{0,99}\.(png|jpe?g|gif|webp)$/i;
export const ELEMENT_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const base = { x: num.min(-1e5).max(1e5), y: num.min(-1e5).max(1e5) };
const box = { w: num.min(1).max(1e5), h: num.min(1).max(1e5) };

/** Pinned to a corner of the window (Phase 39), so the element is in Group 0: always visible, sized by the window's width, not moved by pan or zoom. */
const pinOf = z.object({ corner: z.enum(PIN_CORNERS), inset: num.min(0).max(50).default(1.5), size: num.min(0.5).max(100), dx: num.min(0).max(100).optional(), dy: num.min(0).max(100).optional() });

export const TemplateElementSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    ...base,
    text: z.string().max(500),
    fontSize: num.min(4).max(500).default(32),
    color: color.default("#111827"),
    bold: bool.optional(),
    /** The font family: absent is the sans stack. */
    font: z.enum(["serif", "mono"]).optional(),
    w: num.min(1).max(1e5).optional(),
    align: z.enum(["left", "center", "right"]).optional(),
    pin: pinOf.optional(),
  }),
  z.object({
    kind: z.literal("shape"),
    form: z.enum(SHAPE_FORMS).default("rect"),
    /** Corners of a `polygon` as pairs of fractions of the box (x then y, 0 to 1), flat: 0.5, 0, 1, 1, 0, 1. */
    points: z.array(num.min(-1).max(2)).min(6).max(128).refine((p) => p.length % 2 === 0, "A polygon needs pairs of numbers.").optional(),
    ...base,
    ...box,
    fill: color.default("#ffffff"),
    stroke: color.optional(),
    strokeWidth: num.min(0.5).max(100).optional(),
    radius: num.min(0).max(1e4).optional(),
    opacity: num.min(0).max(1).optional(),
    shadow: z.object({ dx: num, dy: num, color }).optional(),
  }),
  z.object({
    kind: z.literal("image"),
    ...base,
    ...box,
    /** A file in the template's folder. */
    asset: z.string().regex(ASSET_RE),
    alt: z.string().max(200).default(""),
  }),
  z.object({
    kind: z.literal("line"),
    /** Absolute canvas coordinates, x then y, at least two points. */
    points: z.array(num.min(-1e5).max(1e5)).min(4).max(400).refine((p) => p.length % 2 === 0, "A line needs pairs of numbers."),
    color: color.default("#111827"),
    width: num.min(0.5).max(80).default(3),
    dash: z.tuple([num.min(0.05).max(1000), num.min(0.05).max(1000)]).optional(),
    arrow: bool.optional(),
    /** Draw as a smooth curve through the points. */
    smooth: bool.optional(),
  }),
]);
export type TemplateElement = z.infer<typeof TemplateElementSchema>;

/**
 * One piece of motion in a group (Phase 53, animated templates): what happens to an element when the step is reached. `target` is an element, or
 * `@group` for every element of a group of this template (to dim or re-colour a whole layer at once). A slide made from the template gets these as
 * the group's effects, so the presenter, the editor and the presentation window all play them the way they play any effect.
 */
export const TemplateMotionSchema = z.object({
  type: z.enum(EFFECT_TYPES),
  target: z.string().min(1).max(100),
  timing: z.enum(["with", "after"]).optional(),
  delay: num.min(0).max(60).optional(),
  duration: num.min(0.05).max(60).optional(),
  dx: num.optional(),
  dy: num.optional(),
  text: z.string().max(500).optional(),
  color: color.optional(),
});
export type TemplateMotion = z.infer<typeof TemplateMotionSchema>;

export const TemplateGroupSchema = z.object({ name: z.string().max(120).default(""), notes: z.string().max(2000).default(""), elements: z.array(z.string()).default([]), motion: z.record(z.string(), TemplateMotionSchema).optional() });
export type TemplateGroup = z.infer<typeof TemplateGroupSchema>;

/**
 * Something a slide made from this template can add (Phase 51): another stage, row or step. `unit` is the last repeated part, a copy of which is added
 * `pitch` further along `axis`. With `fit` the whole row of units stays between `span[0]` and `span[1]` (so each one moves closer; `family` is every
 * element on that grid, `squeeze` the ones that also get narrower). With `grow` the canvas gets longer by `pitch` (`move` shifts what comes after,
 * `stretch` lengthens panels and lines that hold the units).
 */
export interface Extension {
  label: string;
  unit: string[];
  axis: "x" | "y";
  pitch: number;
  /** How many units the template itself has. */
  count: number;
  /** The most there can be, the template's own included. */
  max: number;
  layout: "fit" | "grow";
  /** For `fit`: where the first and the last unit sit along the axis (their centres). */
  span?: [number, number];
  family: string[];
  squeeze: string[];
  move: string[];
  stretch: string[];
  /** What the copy says instead of the original, by element. */
  text: Record<string, string>;
  /** Elements whose number goes up by one in the copy (`05` becomes `06`). */
  renumber: string[];
  /** The new step's name and narration; `{n}` is the number of the new unit. */
  stepName: string;
  stepNotes: string;
}

export const EXTENSION_ID_RE = ELEMENT_ID_RE;

export interface DiagramRegion { x: number; y: number; w: number; h: number }

export interface Template {
  title: string;
  description: string;
  /** What kind of layout it is, such as `flow` or `timeline`. Free text, lower case; empty when not set. */
  type: string;
  /** Suggestions for when to pick this template, one sentence each. */
  whenToUse: string[];
  tags: string[];
  /** `background` is a #rrggbb colour, or `transparent` (nothing is drawn behind the elements). */
  canvas: { width: number; height: number; background: string; /** A picture over the whole canvas, behind the elements; not drawn when the background is transparent. */ image?: string };
  /** Where a diagram from the diagram kit goes on a slide made from this template (canvas units). Absent for a template that is not for diagrams. */
  diagram?: DiagramRegion;
  /** In drawing order: the first is at the back. */
  elements: Record<string, TemplateElement>;
  groups: Record<string, TemplateGroup>;
  /** What a slide made from this template can add, by name. Absent or empty means the template is not extensible. */
  extend?: Record<string, Extension>;
}

/** The things a template can add, in the order it lists them. */
export const extensionsOf = (t: { extend?: Record<string, Extension> }): [string, Extension][] => Object.entries(t.extend ?? {});
export const isExtensible = (t: { extend?: Record<string, Extension> }): boolean => extensionsOf(t).length > 0;

export const emptyTemplate = (title = "New template"): Template => ({ title, description: "", type: "", whenToUse: [], tags: [], canvas: { width: 1280, height: 720, background: "#ffffff" }, elements: {}, groups: {} });

/** Template types suggested in the editor; any other word is allowed. */
export const TEMPLATE_TYPES = ["flow", "timeline", "list", "comparison", "cycle", "hierarchy", "stack", "title"] as const;

export const normalizeType = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 30);

/** Templates that match every word of `query` in their title, type, description, when-to-use lines or tags; best matches first. Empty query keeps the order. */
export function searchTemplates<T extends { title: string; type: string; description: string; whenToUse: string[]; tags: string[] }>(list: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.length === 0) return [...list];
  const scored: { t: T; score: number }[] = [];
  for (const t of list) {
    let score = 0, ok = true;
    for (const w of words) {
      const s = t.tags.some((x) => x.toLowerCase() === w) || t.type.toLowerCase() === w ? 4
        : t.title.toLowerCase().includes(w) ? 3
        : t.tags.some((x) => x.toLowerCase().includes(w)) || t.type.toLowerCase().includes(w) ? 2
        : t.description.toLowerCase().includes(w) || t.whenToUse.some((x) => x.toLowerCase().includes(w)) ? 1 : 0;
      if (s === 0) { ok = false; break; }
      score += s;
    }
    if (ok) scored.push({ t, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.t); // stable: ties keep the list order
}

export class TemplateError extends Error {}

const numbers = (n: YamlNode | undefined) => asList(n).map(Number);

/** Reads `template.yaml`. Throws a `TemplateError` that says which element is wrong. */
export function parseTemplate(text: string, fallbackTitle = "Template"): Template {
  const y = parseYaml(text);
  const canvas = asMap(y.canvas);
  const out = emptyTemplate(asString(y.title) || fallbackTitle);
  out.description = asString(y.description);
  out.type = normalizeType(asString(y.type));
  out.whenToUse = asList(y.when_to_use).map((s) => s.trim()).filter(Boolean).slice(0, 20);
  out.tags = normalizeTags(asList(y.tags));
  const w = Number(asString(canvas.width) || out.canvas.width), h = Number(asString(canvas.height) || out.canvas.height);
  if (!(w >= 10 && w <= 20000 && h >= 10 && h <= 20000)) throw new TemplateError("The canvas width and height must be between 10 and 20000.");
  out.canvas = { width: w, height: h, background: /^#[0-9a-fA-F]{6}$/.test(asString(canvas.background)) || asString(canvas.background) === TRANSPARENT ? asString(canvas.background) : "#ffffff" };
  if (ASSET_RE.test(asString(canvas.image))) out.canvas.image = asString(canvas.image);
  if (y.diagram !== undefined) {
    const d = asMap(y.diagram);
    const r = z.object({ x: num.min(0).max(1e5), y: num.min(0).max(1e5), w: num.min(10).max(1e5), h: num.min(10).max(1e5) }).safeParse({ x: asString(d.x), y: asString(d.y), w: asString(d.w), h: asString(d.h) });
    if (!r.success) throw new TemplateError(`diagram: ${r.error.issues[0]?.path.join(".") || "value"} ${r.error.issues[0]?.message ?? "is not valid"}. It needs x, y, w and h, in canvas units.`);
    out.diagram = r.data;
  }
  const elements = asMap(y.elements);
  if (Object.keys(elements).length > MAX_ELEMENTS) throw new TemplateError(`A template has at most ${MAX_ELEMENTS} elements.`);
  for (const [id, raw] of Object.entries(elements)) {
    if (!ELEMENT_ID_RE.test(id)) throw new TemplateError(`"${id}" cannot be an element name: start with a letter, then letters, digits, - or _.`);
    const m: YamlMap = asMap(raw);
    const input: Record<string, unknown> = { ...m };
    if (m.points !== undefined) input.points = numbers(m.points);
    if (m.dash !== undefined) input.dash = numbers(m.dash);
    if (m.shadow !== undefined) input.shadow = { ...asMap(m.shadow) };
    if (m.pin !== undefined) input.pin = { ...asMap(m.pin) };
    const r = TemplateElementSchema.safeParse(input);
    if (!r.success) throw new TemplateError(`Element "${id}": ${r.error.issues[0]?.path.join(".") || "value"} ${r.error.issues[0]?.message ?? "is not valid"}.`);
    out.elements[id] = r.data;
  }
  for (const [id, raw] of Object.entries(asMap(y.groups))) {
    if (!ELEMENT_ID_RE.test(id)) throw new TemplateError(`"${id}" cannot be a group name: start with a letter, then letters, digits, - or _.`);
    const g = asMap(raw);
    out.groups[id] = { name: asString(g.name), notes: asString(g.notes), elements: asList(g.elements).filter((e) => e in out.elements) };
    const motion = asMap(g.motion);
    for (const [mid, mraw] of Object.entries(motion)) {
      if (!ELEMENT_ID_RE.test(mid)) throw new TemplateError(`"${mid}" cannot be a motion name in group "${id}".`);
      const r = TemplateMotionSchema.safeParse({ ...asMap(mraw) });
      if (!r.success) throw new TemplateError(`Motion "${mid}" in group "${id}": ${r.error.issues[0]?.path.join(".") || "value"} ${r.error.issues[0]?.message ?? "is not valid"}.`);
      (out.groups[id].motion ??= {})[mid] = r.data;
    }
  }
  for (const [id, g] of Object.entries(out.groups)) {
    for (const [mid, m] of Object.entries(g.motion ?? {})) {
      const ok = m.target.startsWith("@") ? m.target.slice(1) in out.groups : m.target in out.elements;
      if (!ok) throw new TemplateError(`Motion "${mid}" in group "${id}" points at "${m.target}", which is not in the template.`);
    }
  }
  const ext = asMap(y.extend);
  for (const [id, raw] of Object.entries(ext)) {
    if (!EXTENSION_ID_RE.test(id)) throw new TemplateError(`"${id}" cannot be the name of something to add: start with a letter, then letters, digits, - or _.`);
    (out.extend ??= {})[id] = parseExtension(id, asMap(raw), out);
  }
  return out;
}

function parseExtension(id: string, m: YamlMap, t: Template): Extension {
  const bad = (msg: string): never => { throw new TemplateError(`Extension "${id}": ${msg}`); };
  const ids = (key: string): string[] => {
    const list = asList(m[key]).map((s) => s.trim()).filter(Boolean);
    for (const e of list) if (!(e in t.elements)) bad(`${key} names "${e}", which is not an element.`);
    return list;
  };
  const unit = ids("unit");
  if (unit.length === 0) bad("unit must name at least one element, the part that gets copied.");
  const axis = asString(m.axis) === "y" ? "y" : "x";
  const pitch = Number(asString(m.pitch));
  if (!Number.isFinite(pitch) || pitch === 0 || Math.abs(pitch) > 1e5) bad("pitch must be the distance from one unit to the next, not zero.");
  const count = Math.round(Number(asString(m.count) || 1));
  const max = Math.round(Number(asString(m.max) || count + 1));
  if (!(count >= 1 && max > count && max <= 100)) bad("count is how many units the template has and max how many there can be at most, more than count.");
  const layout = asString(m.layout) === "fit" ? "fit" : "grow";
  let span: [number, number] | undefined;
  if (layout === "fit") {
    const sp = numbers(m.span);
    if (sp.length !== 2 || !sp.every(Number.isFinite) || sp[0] === sp[1]) bad("a fit layout needs span: [first, last], where the first and the last unit sit.");
    span = [sp[0]!, sp[1]!];
  }
  const text: Record<string, string> = {};
  for (const [k, v] of Object.entries(asMap(m.text))) {
    if (!(k in t.elements)) bad(`text names "${k}", which is not an element.`);
    text[k] = asString(v);
  }
  return {
    label: asString(m.label).trim() || "Add another",
    unit, axis, pitch, count, max, layout, ...(span ? { span } : {}),
    family: ids("family"), squeeze: ids("squeeze"), move: ids("move"), stretch: ids("stretch"),
    text, renumber: ids("renumber"),
    stepName: asString(m.step_name).trim() || "Step {n}", stepNotes: asString(m.step_notes),
  };
}

export function serializeTemplate(t: Template): string {
  const elements: Record<string, Emittable> = {};
  for (const [id, e] of Object.entries(t.elements)) elements[id] = { ...(e as Record<string, Emittable | undefined>) };
  const groups: Record<string, Emittable> = {};
  for (const [id, g] of Object.entries(t.groups)) groups[id] = { name: g.name, ...(g.notes ? { notes: g.notes } : {}), elements: g.elements, ...(g.motion && Object.keys(g.motion).length ? { motion: Object.fromEntries(Object.entries(g.motion).map(([k, m]) => [k, { ...m }])) as Record<string, Emittable> } : {}) };
  const extend: Record<string, Emittable> = {};
  for (const [id, x] of extensionsOf(t)) {
    extend[id] = {
      label: x.label, unit: x.unit, axis: x.axis, pitch: x.pitch, count: x.count, max: x.max, layout: x.layout,
      ...(x.span ? { span: x.span } : {}),
      ...(x.family.length ? { family: x.family } : {}), ...(x.squeeze.length ? { squeeze: x.squeeze } : {}),
      ...(x.move.length ? { move: x.move } : {}), ...(x.stretch.length ? { stretch: x.stretch } : {}),
      ...(Object.keys(x.text).length ? { text: x.text } : {}), ...(x.renumber.length ? { renumber: x.renumber } : {}),
      step_name: x.stepName, ...(x.stepNotes ? { step_notes: x.stepNotes } : {}),
    };
  }
  const tags = normalizeTags(t.tags);
  const whenToUse = t.whenToUse.map((s) => s.trim()).filter(Boolean);
  return (
    `# A template: a canvas and its elements. The app reads and writes it.\n` +
    emitMap({ title: t.title, ...(normalizeType(t.type) ? { type: normalizeType(t.type) } : {}), description: t.description, ...(whenToUse.length ? { when_to_use: whenToUse } : {}), ...(tags.length ? { tags } : {}), canvas: { width: t.canvas.width, height: t.canvas.height, background: t.canvas.background, ...(t.canvas.image ? { image: t.canvas.image } : {}) }, ...(t.diagram ? { diagram: { ...t.diagram } } : {}) }) +
    (Object.keys(elements).length ? `elements:\n${emitMap(elements, 2)}` : "") +
    (Object.keys(groups).length ? `groups:\n${emitMap(groups, 2)}` : "") +
    (Object.keys(extend).length ? `extend:\n${emitMap(extend, 2)}` : "")
  );
}

/** The `extend:` part of a template as text, for editing; empty when there is none. */
export function extendText(t: Template): string {
  const text = serializeTemplate(t);
  const at = text.indexOf("\nextend:\n");
  return at < 0 ? "" : text.slice(at + "\nextend:\n".length).split("\n").map((l) => l.replace(/^ {2}/, "")).join("\n").trimEnd() + "\n";
}

/** The template with its `extend:` part replaced by `text`. Throws a `TemplateError` that says what is wrong with it. */
export function withExtendText(t: Template, text: string): Template {
  const { extend: _old, ...rest } = t;
  if (!text.trim()) return rest;
  const body = text.trimEnd().split("\n").map((l) => (l ? `  ${l}` : l)).join("\n");
  const parsed = parseTemplate(`${serializeTemplate(rest)}extend:\n${body}\n`);
  return { ...rest, ...(parsed.extend ? { extend: parsed.extend } : {}) };
}

/** Where a template's folder is named after what it is for: `Timeline infographic` is `timeline-infographic`. */
export function templateFolderName(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** An id for a new element: `box`, `box2`, `box3` ... */
export function newElementId(t: Template, stem: string): string {
  let n = 1, id = stem;
  while (id in t.elements) id = `${stem}${++n}`;
  return id;
}

/** The image files a template uses. */
export const templateAssets = (t: Template): string[] => [...new Set([...(t.canvas.image ? [t.canvas.image] : []), ...Object.values(t.elements).flatMap((e) => (e.kind === "image" ? [e.asset] : []))])];

/** The canvas picture as a prop, or null when there is none or the background is transparent (see-through means nothing is behind the elements). */
export function canvasImageProp(t: Template, asset: (name: string) => string = (n) => n): Prop | null {
  if (!t.canvas.image || t.canvas.background === TRANSPARENT) return null;
  return { id: "background-image", kind: "image", asset: asset(t.canvas.image), alt: "", x: 0, y: 0, w: t.canvas.width, h: t.canvas.height };
}

// ---- from a template to a slide ----

const round = (n: number) => Math.round(n * 100) / 100;
const pairsOf = (flat: readonly number[]): [number, number][] => Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[2 * i]!, flat[2 * i + 1]!]);

/** The prop one element becomes on a slide. `asset` maps a template image name to the name it is given in the slide's assets. */
export function elementToProp(id: string, e: TemplateElement, asset: (name: string) => string = (n) => n): Prop {
  switch (e.kind) {
    case "text":
      return { id, kind: "text", text: e.text, x: e.x, y: e.y, fontSize: e.fontSize, color: e.color, ...(e.bold ? { bold: true } : {}), ...(e.font ? { font: e.font } : {}), ...(e.w ? { w: e.w } : {}), ...(e.align ? { align: e.align } : {}), ...(e.pin ? { pin: e.pin } : {}) };
    case "shape":
      return { id, kind: "shape", form: e.form, x: e.x, y: e.y, w: e.w, h: e.h, fill: e.fill, alt: "", ...(e.stroke ? { stroke: e.stroke } : {}), ...(e.strokeWidth ? { strokeWidth: e.strokeWidth } : {}), ...(e.radius ? { radius: e.radius } : {}), ...(e.points ? { points: pairsOf(e.points) } : {}), ...(e.opacity !== undefined ? { opacity: e.opacity } : {}), ...(e.shadow ? { shadow: e.shadow } : {}) };
    case "image":
      return { id, kind: "image", asset: asset(e.asset), alt: e.alt, x: e.x, y: e.y, w: e.w, h: e.h };
    case "line": {
      const xs = e.points.filter((_, i) => i % 2 === 0), ys = e.points.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs), y = Math.min(...ys);
      const w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
      const pts: [number, number][] = xs.map((px, i) => [round(px - x), round(ys[i]! - y)]);
      return { id, kind: "drawing", x: round(x), y: round(y), w: round(w), h: round(h), vw: round(w), vh: round(h), strokes: [{ color: e.color, width: e.width, points: pts }], alt: "", ...(e.dash ? { dash: e.dash } : {}), ...(e.arrow ? { arrow: true } : {}), ...(e.smooth ? { smooth: true } : {}) };
    }
  }
}

/** The SVG a template slide is drawn on: just the background. A rect that covers the canvas is the page background to the SVG importer, so it needs no group and stays visible. */
export function templateSvg(t: Template): string {
  const { width: w, height: h, background } = t.canvas;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect x="0" y="0" width="${w}" height="${h}" fill="${background === TRANSPARENT ? "none" : background}"/></svg>\n`;
}

/** True when the template has motion: some element moves, changes or travels as a step is reached (Phase 53). */
export const isAnimated = (t: { groups: Record<string, TemplateGroup> }): boolean => Object.values(t.groups).some((g) => Object.keys(g.motion ?? {}).length > 0);
/** How many of its steps have motion. */
export const animatedSteps = (t: { groups: Record<string, TemplateGroup> }): number => Object.values(t.groups).filter((g) => Object.keys(g.motion ?? {}).length > 0).length;

const MOTION_SECONDS: Partial<Record<Effect["type"], number>> = { move: 0.6, dim: 0.6, undim: 0.6, pulse: 0.6, travel: 2.4, settext: 0.05, recolor: 0.05 };

/** A group's motion as effects: `@group` targets become one effect per element of that group. */
function motionEffects(t: Template, gid: string, g: TemplateGroup): Effect[] {
  const out: Effect[] = [];
  for (const [mid, m] of Object.entries(g.motion ?? {})) {
    const targets = m.target.startsWith("@") ? (t.groups[m.target.slice(1)]?.elements ?? []).filter((e) => e in t.elements) : [m.target];
    targets.forEach((target, i) => {
      const parsed = EffectSchema.safeParse({
        id: (targets.length > 1 ? `${gid}-${mid}-${i + 1}` : `${gid}-${mid}`).slice(0, 64), type: m.type, target, timing: m.timing ?? "with", delay: m.delay ?? 0, duration: m.duration ?? MOTION_SECONDS[m.type] ?? 0.8,
        ...(m.dx !== undefined ? { dx: m.dx } : {}), ...(m.dy !== undefined ? { dy: m.dy } : {}), ...(m.text !== undefined ? { text: m.text } : {}), ...(m.color ? { color: m.color } : {}),
      });
      if (parsed.success) out.push(parsed.data);
    });
  }
  return out;
}

/** The props as the template ends: every move done, every word and colour changed (the still that a thumbnail or a printout shows). */
export function endStateProps(t: Template, asset?: (name: string) => string): Prop[] {
  const { props: made, groups } = templateToMeta(t, asset);
  const props = made ?? [];
  if (!isAnimated(t)) return props;
  const mods = effectState({ groups, props }, groups.length).mods;
  return props.map((p) => modifiedProp(p, mods.get(p.id)));
}

/** The slide's props and groups. Elements in no group are on screen from the start; a group's elements appear with its step. */
export function templateToMeta(t: Template, asset?: (name: string) => string): Pick<Meta, "props" | "groups"> {
  const bg = canvasImageProp(t, asset);
  const props = [...(bg ? [bg] : []), ...Object.entries(t.elements).map(([id, e]) => elementToProp(id, e, asset))];
  const grouped = new Set<string>();
  const groups = Object.entries(t.groups).map(([id, g]) => {
    const own = g.elements.filter((e) => e in t.elements && !grouped.has(e));
    own.forEach((e) => grouped.add(e));
    const effects = motionEffects(t, id, g);
    return { id, name: g.name, notes: g.notes, elements: [] as string[], props: own, ...(effects.length ? { effects } : {}) };
  });
  return { props, groups };
}
