import { MAX_PROPS, type Prop } from "./effects";
import { newId, type Group, type Meta } from "./presentation";
import type { Extension } from "./template";

/**
 * Extending a slide made from a template (Phase 51). The template says what can be added (see `Extension`); this is the pure part that does it:
 * it copies the last unit one step further along, makes room (moving the units closer, or growing the canvas), and gives the copy its own step in the
 * animation flow. Nothing here touches the disk.
 */

export type Axis = "x" | "y";

export interface ExtendResult {
  meta: Meta;
  /** The canvas got longer along this axis by this much (a `grow` layout): the slide's background has to follow. */
  grow?: { axis: Axis; by: number };
  /** The ids of the props the copy added, and the id of the step they are in. */
  added: string[];
  groupId: string;
}

export type ExtendProblem = { error: string };

/** How many of an extension have been added to this slide. */
export const addedCount = (meta: Pick<Meta, "template">, id: string): number => meta.template?.added?.[id] ?? 0;

/** How many units there are now, the template's own included. */
export const unitCount = (meta: Pick<Meta, "template">, id: string, ext: Extension): number => ext.count + addedCount(meta, id);

/** How many more can be added. */
export const roomFor = (meta: Pick<Meta, "template">, id: string, ext: Extension): number => Math.max(0, ext.max - unitCount(meta, id, ext));

/** The id a unit element has in the n-th copy: `stage-6`, then `stage-6-c1`, `stage-6-c2`. */
export const copyId = (id: string, n: number): string => (n === 0 ? id : `${id}-c${n}`);

const round = (n: number) => Math.round(n * 100) / 100;

// ---- geometry along one axis ----

const pos = (p: Prop, a: Axis): number => p[a];
const sizeOf = (p: Prop, a: Axis): number => (p.kind === "text" ? (a === "x" ? p.w ?? 0 : 0) : a === "x" ? p.w : p.h);
/** The middle of a prop along the axis. A text without a height counts as about one line. */
const centre = (p: Prop, a: Axis): number => (p.kind === "text" && a === "y" ? p.y + p.fontSize * 0.6 : pos(p, a) + sizeOf(p, a) / 2);

function setAlong(p: Prop, a: Axis, position: number, size?: number): Prop {
  const next: Record<string, unknown> = { ...p, [a]: round(position) };
  if (size !== undefined) next[a === "x" ? "w" : "h"] = round(Math.max(1, size));
  return next as Prop;
}

const shifted = (p: Prop, a: Axis, d: number): Prop => ({ ...p, [a]: round(pos(p, a) + d) }) as Prop;

/** A drawing prop's strokes in the slide's own units, along one axis. */
function pointsAlong(p: Extract<Prop, { kind: "drawing" }>, a: Axis): number[][] {
  const k = (a === "x" ? p.w / p.vw : p.h / p.vh) || 1;
  return p.strokes.map((s) => s.points.map((pt) => pos(p, a) + pt[a === "x" ? 0 : 1] * k));
}

/** Moves every point of a drawing along the axis (`f` gets a point's place and returns its new one), then refits the drawing around them. */
function mapDrawing(p: Extract<Prop, { kind: "drawing" }>, a: Axis, f: (at: number) => number): Prop {
  const abs = pointsAlong(p, a).map((pts) => pts.map(f));
  const all = abs.flat();
  const lo = Math.min(...all), hi = Math.max(...all);
  const len = Math.max(1, hi - lo);
  const i = a === "x" ? 0 : 1;
  const strokes = p.strokes.map((s, si) => ({ ...s, points: s.points.map((pt, pi) => { const q = [...pt] as [number, number]; q[i] = round(abs[si]![pi]! - lo); return q; }) }));
  return { ...p, [a]: round(lo), [a === "x" ? "w" : "h"]: round(len), [a === "x" ? "vw" : "vh"]: round(len), strokes } as Prop;
}

function moveProp(p: Prop, a: Axis, d: number): Prop {
  return shifted(p, a, d);
}

/** Makes a panel or a line longer along the axis by `d` (a line keeps its start and moves its far end). */
function stretchProp(p: Prop, a: Axis, d: number): Prop {
  if (p.kind === "drawing") {
    const all = pointsAlong(p, a).flat();
    const far = d >= 0 ? Math.max(...all) : Math.min(...all);
    return mapDrawing(p, a, (at) => (Math.abs(at - far) < 0.5 ? at + d : at));
  }
  if (p.kind === "text") return p;
  return setAlong(p, a, pos(p, a), sizeOf(p, a) + Math.abs(d)) as Prop;
}

/** Moves the unit's elements to where the grid puts them: each one goes with the unit it sits on (or between two, for a connector). */
function respace(p: Prop, a: Axis, origin: number, was: number, now: number, squeeze: boolean): Prop {
  const k = (at: number) => Math.round((2 * (at - origin)) / was) / 2; // half steps, for what sits between two units
  if (p.kind === "drawing") return mapDrawing(p, a, (at) => at + k(at) * (now - was));
  const c = centre(p, a);
  const delta = k(c) * (now - was);
  const size = sizeOf(p, a);
  if (squeeze && size > 0) {
    const ns = Math.max(1, (size * now) / was);
    return setAlong(p, a, c + delta - ns / 2, ns);
  }
  return shifted(p, a, delta);
}

/** The distance between neighbouring units: fixed for a grow layout, and for a fit layout whatever spreads `units` of them between the two ends of the span. */
const gridPitch = (ext: Extension, units: number): number => (ext.span ? (ext.span[1] - ext.span[0]) / Math.max(1, units - 1) : ext.pitch);

/** Increases the last number in `text` by one, keeping its width (`05` becomes `06`, `#1046` becomes `#1047`); a single letter goes to the next one. */
export function nextNumber(text: string): string {
  if (/^[A-Ya-y]$/.test(text)) return String.fromCharCode(text.charCodeAt(0) + 1); // an option letter: D becomes E
  const m = /(\d+)(?!.*\d)/.exec(text);
  if (!m) return text;
  const n = String(Number(m[1]) + 1).padStart(m[1]!.length, "0");
  return text.slice(0, m.index) + n + text.slice(m.index + m[1]!.length);
}

// ---- the step in the flow ----

function topIndexOfProp(groups: readonly Group[], ids: ReadonlySet<string>): number {
  const has = (g: { props?: string[]; children?: unknown[] }): boolean =>
    (g.props ?? []).some((id) => ids.has(id)) || ((g.children as { props?: string[]; children?: unknown[] }[] | undefined) ?? []).some(has);
  let found = -1;
  groups.forEach((g, i) => { if (has(g)) found = i; });
  return found;
}

// ---- the whole thing ----

export interface Canvas { w: number; h: number }

/** Why this extension cannot be used on this slide now, or null when it can. */
export function whyNot(meta: Meta, id: string, ext: Extension): string | null {
  if (roomFor(meta, id, ext) === 0) return `There is room for ${ext.max} at most.`;
  const have = new Set((meta.props ?? []).map((p) => p.id));
  const n = addedCount(meta, id);
  if (!ext.unit.some((u) => have.has(copyId(u, n)))) return "The part that would be copied has been deleted from this slide.";
  if ((meta.props ?? []).length + ext.unit.length > MAX_PROPS) return `A slide has at most ${MAX_PROPS} props.`;
  return null;
}

/** Adds one unit. Returns the new meta, or what is in the way. */
export function extendSlide(meta: Meta, id: string, ext: Extension): ExtendResult | ExtendProblem {
  const why = whyNot(meta, id, ext);
  if (why) return { error: why };
  const a = ext.axis;
  const n = addedCount(meta, id);
  const before = unitCount(meta, id, ext);
  const total = before + 1;
  let props = [...(meta.props ?? [])];
  const byId = new Map(props.map((p) => [p.id, p]));

  // 1. the copy, one pitch on from the unit it is made from (a fit layout's pitch is whatever the units are spaced at now)
  const fit = ext.layout === "fit" && !!ext.span;
  const was = gridPitch(ext, before);
  const now = gridPitch(ext, total);
  const stepBy = fit ? was : ext.pitch;
  const sourceIds = ext.unit.filter((u) => byId.has(copyId(u, n)));
  const addedIds: string[] = [];
  const copies: Prop[] = sourceIds.map((u) => {
    const src = byId.get(copyId(u, n))!;
    const cid = copyId(u, n + 1);
    addedIds.push(cid);
    let c: Prop = { ...moveProp(src, a, stepBy), id: cid } as Prop;
    if (c.kind === "text") {
      if (ext.text[u] !== undefined) c = { ...c, text: ext.text[u]! };
      else if (ext.renumber.includes(u) && src.kind === "text") c = { ...c, text: nextNumber(src.text) };
    }
    return c;
  });
  // the copy sits in the drawing order right after the last prop it is made from
  const lastAt = Math.max(...sourceIds.map((u) => props.findIndex((p) => p.id === copyId(u, n))));
  props.splice(lastAt + 1, 0, ...copies);

  // 2. room for it
  let grow: ExtendResult["grow"];
  if (fit) {
    const family = new Set<string>();
    for (const f of [...ext.family, ...ext.unit]) for (let k = 0; k <= n + 1; k++) family.add(copyId(f, k));
    const squeeze = new Set<string>();
    for (const f of ext.squeeze) for (let k = 0; k <= n + 1; k++) squeeze.add(copyId(f, k));
    // the copy was put one old pitch on, so it is on the old grid like the rest
    props = props.map((p) => (family.has(p.id) ? respace(p, a, ext.span![0], was, now, squeeze.has(p.id)) : p));
  } else {
    const d = ext.pitch;
    const move = new Set(ext.move), stretch = new Set(ext.stretch);
    props = props.map((p) => (move.has(p.id) ? moveProp(p, a, d) : stretch.has(p.id) ? stretchProp(p, a, d) : p));
    grow = { axis: a, by: Math.abs(d) };
  }

  // 3. its own step, after the step that holds the unit it was copied from
  const groups = [...(meta.groups as Group[])];
  const at = topIndexOfProp(groups, new Set(sourceIds.map((u) => copyId(u, n))));
  const gid = newId();
  const name = ext.stepName.replace(/\{n\}/g, String(total));
  const notes = ext.stepNotes.replace(/\{n\}/g, String(total));
  const step = { id: gid, name, notes, elements: [] as string[], props: addedIds } as Group;
  groups.splice(at < 0 ? groups.length : at + 1, 0, step);

  const added = { ...(meta.template?.added ?? {}), [id]: n + 1 };
  const next: Meta = { ...meta, props, groups, template: { name: meta.template?.name ?? "", added } };
  return { meta: next, ...(grow ? { grow } : {}), added: addedIds, groupId: gid };
}

/** Makes a template slide's background SVG longer (or wider) by `by` units: its size, its view box and the rect that fills it. */
export function growSvg(svg: string, axis: Axis, by: number): string {
  const num = (s: string) => Number(s);
  const grown = (v: number) => String(round(v + by));
  let out = svg.replace(/viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/, (_m, x, y, w, h) => `viewBox="${x} ${y} ${axis === "x" ? grown(num(w)) : w} ${axis === "y" ? grown(num(h)) : h}"`);
  const dim = axis === "x" ? "width" : "height";
  out = out.replace(new RegExp(`(<svg[^>]*?\\s)${dim}="([\\d.]+)"`), (_m, pre, v) => `${pre}${dim}="${grown(num(v))}"`);
  // the first rect that starts at the corner is the background
  out = out.replace(new RegExp(`(<rect[^>]*?\\sx="0"[^>]*?\\sy="0"[^>]*?\\s)${dim}="([\\d.]+)"`), (_m, pre, v) => `${pre}${dim}="${grown(num(v))}"`);
  return out;
}
