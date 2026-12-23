import { z } from "zod";

/**
 * Props and effects (Phase 24). A prop is something the author puts on the canvas (text or an image). An effect is something that
 * happens when a step is reached. Pure TypeScript, no DOM, like the rest of `src/model`.
 *
 * What is on screen at step N is a fold over the effects of groups 1..N (`effectState`), never something remembered from watching:
 * going back, jumping and reloading therefore always show the right thing. The animations are played only for a forward step.
 */

/** Prop ids never contain a colon; element keys (`n:A`, `g:id`, `p:2.1`) always do. That tells an effect's target apart. */
export const isElementTarget = (target: string) => target.includes(":");

export const MAX_PROPS = 160;
export const MAX_EFFECTS_PER_GROUP = 200;
export const MAX_PROP_TEXT = 500;
export const MAX_SECONDS = 60;

/** Images are files in the presentation's assets folder; the name is checked so it cannot point outside it. */
export const IMAGE_FILE_RE = /^[A-Za-z0-9_-][A-Za-z0-9 _.-]{0,99}\.(png|jpe?g|gif|webp)$/i;

const coord = z.number().finite().min(-1e5).max(1e5);
const size = z.number().finite().min(1).max(1e5);
const propId = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "A prop id has letters, digits, - and _ only.");

export const REVEAL_STYLES = ["instant", "fade", "pop", "slide", "pen", "type"] as const;
/** The side a slide comes in from, or the edge a fill grows from (`left`: it starts at the left edge and moves right; `bottom`: it rises). */
/** The drawing an `encircle` (ring, box), `stamp` (check, cross) or `mark` (marker, underline) makes. */
export const MARK_FORMS = ["ring", "box", "check", "cross", "marker", "underline"] as const;
export type MarkForm = (typeof MARK_FORMS)[number];
export const MARK_FORMS_OF = { encircle: ["ring", "box"], stamp: ["check", "cross"], mark: ["marker", "underline"] } as const;
export const DEFAULT_MARK_COLOR = { ring: "#FFB547", box: "#FFB547", check: "#22C55E", cross: "#E5484D", marker: "#FFE066", underline: "#FFE066" } as const;
export const DIRECTIONS = ["left", "right", "top", "bottom"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export type RevealStyle = (typeof REVEAL_STYLES)[number];

/**
 * How a prop appears when its group is reached (Phase 34). Absent means `instant`: it is simply there with its group. The settings
 * are those of an effect: `after` waits for the group's own fade, `trigger: "click"` waits for the presenter. A style that does not
 * suit the prop's kind (a pen on a text) is ignored.
 */
export const RevealSchema = z.object({
  style: z.enum(REVEAL_STYLES),
  timing: z.enum(["with", "after"]).optional(),
  delay: z.number().finite().min(0).max(MAX_SECONDS).optional(),
  duration: z.number().finite().min(0.05).max(MAX_SECONDS).optional(),
  trigger: z.enum(["auto", "click"]).optional(),
  showPen: z.boolean().optional(),
  /** `slide` only: the side it comes in from (default left). */
  dir: z.enum(DIRECTIONS).optional(),
  /** Pen only: how fast the pen draws, in diagram units per second. The time then follows the length of the line (more strokes, longer). It wins over `duration`. */
  speed: z.number().finite().min(5).max(5000).optional(),
});

/**
 * Pinned to a screen corner (Phase 39, Group 0 for props). A pinned text or image is not part of the diagram: it stays in a corner
 * of the window at a size that follows the window's width, ignores pan and zoom, and is on screen at every step (its group, reveal
 * and effects are ignored). `inset` is the distance from the corner (plus `dx` and `dy` along each side) and `size` the image's width, or the text's font size, both
 * in percent of the window's width.
 */
export const PIN_CORNERS = ["tl", "tr", "bl", "br"] as const;
export type PinCorner = (typeof PIN_CORNERS)[number];
export const PinSchema = z.object({
  corner: z.enum(PIN_CORNERS),
  inset: z.number().finite().min(0).max(50).default(1.5),
  size: z.number().finite().min(0.5).max(100),
  /** Extra distance in from the corner along each side (percent of the window's width), to set pinned props side by side. Absent means 0. */
  dx: z.number().finite().min(0).max(100).optional(),
  dy: z.number().finite().min(0).max(100).optional(),
});
export type Pin = z.infer<typeof PinSchema>;

export const TextPropSchema = z.object({
  id: propId,
  kind: z.literal("text"),
  text: z.string().max(MAX_PROP_TEXT),
  /** Top-left corner in diagram units, so the prop follows pan and zoom. */
  x: coord,
  y: coord,
  /** Font size in diagram units. */
  fontSize: z.number().finite().min(4).max(500).default(32),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#111827"),
  bold: z.boolean().optional(),
  /** The font family (Phase 53): absent is the sans stack. */
  font: z.enum(["serif", "mono"]).optional(),
  /** Wrap width in diagram units (Phase 52). Absent means one line per paragraph, as before. */
  w: size.optional(),
  /** Where lines sit in the wrap width (needs `w`). Absent means left. */
  align: z.enum(["left", "center", "right"]).optional(),
  reveal: RevealSchema.optional(),
  pin: PinSchema.optional(),
});

export const SHAPE_FORMS = ["rect", "ellipse", "triangle", "diamond", "chevron", "polygon"] as const;
export type ShapeForm = (typeof SHAPE_FORMS)[number];
const PRESET_POINTS: Record<string, readonly (readonly [number, number])[]> = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  chevron: [[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]],
};
/** The corners of a polygon-like shape as fractions of its box, or null for a box or a circle (a `polygon` with no points is a plain box). */
export function shapePoints(form: ShapeForm, points?: readonly (readonly [number, number])[]): readonly (readonly [number, number])[] | null {
  if (form === "polygon") return points && points.length >= 3 ? points : null;
  return PRESET_POINTS[form] ?? null;
}

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A filled box or ellipse (Phase 52): the cards, circles and bands a template is made of. `shadow` is a copy of the shape behind it, shifted by dx, dy. */
export const ShapePropSchema = z.object({
  id: propId,
  kind: z.literal("shape"),
  form: z.enum(SHAPE_FORMS).default("rect"),
  /** The corners of a `polygon`, as fractions of the box (0 to 1 across and down), so moving and resizing work as for a box. Ignored by the other forms. */
  points: z.array(z.tuple([z.number().finite().min(-1).max(2), z.number().finite().min(-1).max(2)])).min(3).max(64).optional(),
  x: coord,
  y: coord,
  w: size,
  h: size,
  fill: hexColor.default("#ffffff"),
  /** Outline; absent means none. */
  stroke: hexColor.optional(),
  strokeWidth: z.number().finite().min(0.5).max(100).optional(),
  /** Corner radius of a rect, in diagram units. */
  radius: z.number().finite().min(0).max(1e4).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  shadow: z.object({ dx: z.number().finite().min(-1e3).max(1e3), dy: z.number().finite().min(-1e3).max(1e3), color: hexColor }).optional(),
  alt: z.string().max(200).default(""),
  reveal: RevealSchema.optional(),
});

export const ImagePropSchema = z.object({
  id: propId,
  kind: z.literal("image"),
  /** File name inside `<presentation>.assets/`. */
  asset: z.string().regex(IMAGE_FILE_RE, "Use a png, jpeg, gif or webp file name without a folder."),
  alt: z.string().max(200).default(""),
  x: coord,
  y: coord,
  w: size,
  h: size,
  reveal: RevealSchema.optional(),
  pin: PinSchema.optional(),
});

export const MAX_STROKES = 400;
export const MAX_HAND_TEXT = 100;
export const HAND_FONT_NAMES = ["cursive", "print"] as const;
export type HandFontName = (typeof HAND_FONT_NAMES)[number];
export const MAX_DRAWING_POINTS = 4000;
const local = z.number().finite().min(-1e5).max(1e5);

/** One pen stroke of a drawing, in the drawing's own space (0 to `vw` by 0 to `vh`). */
export const StrokeSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().finite().min(0.5).max(80),
  points: z.array(z.tuple([local, local])).min(1).max(MAX_DRAWING_POINTS),
});

/**
 * A drawing the author made with the pen (Phase 31). The strokes live in a local space of `vw` by `vh`, drawn into the box
 * `x, y, w, h` of the diagram, so moving changes `x, y` and resizing changes `w, h` (the strokes scale with the box).
 */
export const DrawingPropSchema = z
  .object({
    id: propId,
    kind: z.literal("drawing"),
    x: coord,
    y: coord,
    w: size,
    h: size,
    vw: size,
    vh: size,
    strokes: z.array(StrokeSchema).min(1).max(MAX_STROKES),
    alt: z.string().max(200).default(""),
    reveal: RevealSchema.optional(),
    /** A dashed line (Phase 52): dash and gap lengths in the drawing's own units; a dash of 0.1 with round ends is a row of dots. */
    dash: z.tuple([z.number().finite().min(0.05).max(1000), z.number().finite().min(0.05).max(1000)]).optional(),
    /** An arrowhead at the end of the last stroke (Phase 52). */
    arrow: z.boolean().optional(),
    /** Draw the strokes as smooth curves through their points (a curved connector) instead of straight segments between them. */
    smooth: z.boolean().optional(),
    /** Handwritten text (Phase 36): the strokes were made from this text, so changing the text or the style makes them again. */
    hand: z.object({ text: z.string().max(MAX_HAND_TEXT), size: z.number().finite().min(4).max(500), font: z.enum(HAND_FONT_NAMES) }).optional(),
  })
  .refine((d) => d.strokes.reduce((n, s) => n + s.points.length, 0) <= MAX_DRAWING_POINTS, { message: `A drawing has at most ${MAX_DRAWING_POINTS} points in all.` });

export const PropSchema = z.discriminatedUnion("kind", [TextPropSchema, ShapePropSchema, ImagePropSchema, DrawingPropSchema]);

export const EASES = ["smooth", "linear", "snap", "spring"] as const;
export type Ease = (typeof EASES)[number];
/** The CSS easing for an ease name; `fallback` is what that effect used before easings existed. */
export const easingCss = (e: Ease | undefined, fallback: string): string => (e === "linear" ? "linear" : e === "snap" ? "cubic-bezier(.7,0,.2,1)" : e === "spring" ? "cubic-bezier(.2,1.5,.4,1)" : e === "smooth" ? "cubic-bezier(.16,1,.3,1)" : fallback);
/** A counting effect's text for the number `n`: the template (`{n}` is replaced) or the bare number, with thousands separators. */
export function countText(e: Pick<Effect, "text" | "decimals">, n: number): string {
  const num = n.toLocaleString("en-US", { minimumFractionDigits: e.decimals ?? 0, maximumFractionDigits: e.decimals ?? 0 });
  return e.text && e.text.includes("{n}") ? e.text.replace("{n}", num) : num;
}
export const EFFECT_TYPES = ["type", "pop", "show", "hide", "draw", "move", "dim", "undim", "settext", "recolor", "pulse", "travel", "scale", "count", "camera", "rotate", "fill", "strike", "blur", "spotlight", "slide", "encircle", "stamp", "mark"] as const;
/** The effects an author adds by hand; the others (Phase 53, animated templates) come from a template's motion and are edited as text. */
export const BASIC_EFFECT_TYPES = ["type", "pop", "show", "hide", "draw"] as const;
/** The effects that change how a prop looks from this step on (they stay), and the two that only decorate a step. */
export const MOD_TYPES = new Set<EffectType>(["move", "dim", "undim", "settext", "recolor", "scale", "count", "rotate", "fill", "strike", "blur", "encircle", "stamp", "mark"]);
/** What a dimmed prop's opacity is multiplied by (the v7 "focus" level). */
export const DIM_LEVEL = 0.35;
export type EffectType = (typeof EFFECT_TYPES)[number];

export const EffectSchema = z.object({
  id: z.string().min(1).max(64),
  /**
   * `type`: a text prop is typed out (and appears). `pop`: a prop appears with a scale-and-fade. `show`: a prop (or a diagram element
   * hidden before) fades in. `hide`: a prop or a diagram element fades out. `draw`: a drawing is drawn stroke by stroke, with a pen.
   */
  type: z.enum(EFFECT_TYPES),
  /** A prop id, or an element key (contains a colon) for a diagram element. */
  target: z.string().min(1).max(200),
  /** `with`: starts as the group appears. `after`: starts when the group's own reveal has finished. */
  timing: z.enum(["with", "after"]).default("with"),
  /** Seconds before it starts, and how long it takes. */
  delay: z.number().finite().min(0).max(MAX_SECONDS).default(0),
  duration: z.number().finite().min(0.05).max(MAX_SECONDS).default(0.8),
  /** `auto` (the default, never written): runs when the group is reached. `click`: waits until the presenter clicks it on the control screen. */
  trigger: z.enum(["auto", "click"]).optional(),
  /** `draw` only: show a pen following the line (the default); written only when false. */
  showPen: z.boolean().optional(),
  /** `move`: how far the prop moves, in diagram units, from where it is at this step. */
  dx: z.number().finite().min(-1e5).max(1e5).optional(),
  dy: z.number().finite().min(-1e5).max(1e5).optional(),
  /** `settext`: the text a text prop says from now on. */
  text: z.string().max(500).optional(),
  /** `recolor`: the colour a text (its text) or a shape (its fill) has from now on. `pulse` and `travel`: the colour of the ring or the packet. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** `scale`: the size the prop has from now on, as a multiple of its drawn size (1 is as drawn). `camera`: how far the view zooms in on the prop, as a multiple of the whole-slide view (1 is the whole slide). */
  scale: z.number().finite().min(0.1).max(10).optional(),
  /** `count`: a number text counts from `from` to `to` (`text` is an optional template like "${n}M", `decimals` the places shown). */
  from: z.number().finite().min(-1e12).max(1e12).optional(),
  to: z.number().finite().min(-1e12).max(1e12).optional(),
  decimals: z.number().int().min(0).max(6).optional(),
  /** How a move, scale, count or camera eases. Absent is `smooth` (the old behaviour). */
  ease: z.enum(EASES).optional(),
  /**
   * Phase 60. `rotate`: `to` is the angle in degrees (absolute, clockwise), about the point `px`, `py` (fractions of the prop's box, 0.5 is
   * the centre). `fill`: `to` is the fraction (0 to 1) of the prop that shows, growing from the side `dir` names (default left); `from` is where it
   * starts (default 0, and the prop starts there before the effect). `strike`: `to` 1 draws a line through it (in `color`, default red), 0 takes it away.
   * `blur`: `to` is the blur in pixels (default 12), 0 makes it sharp. `spotlight`: `to` is how dark everything outside the prop goes (0 to 1,
   * default 0.7), 0 switches it off. `move` with `to` 0: it also fades out as it goes. `slide`: it comes in from the side `dir` names, `dx` far (default 160).
   */
  px: z.number().finite().min(0).max(1).optional(),
  py: z.number().finite().min(0).max(1).optional(),
  dir: z.enum(DIRECTIONS).optional(),
  /** `encircle`: `ring` (default) or `box` around the prop. `stamp`: `check` (default) or `cross` dropped on its corner. `mark`: `marker` (default) behind a text, or `underline`. `to` 0 takes the mark away; `color` overrides the default. */
  form: z.enum(MARK_FORMS).optional(),
  /** `move` only: points the prop passes on the way (offsets from where it starts), joined by a smooth curve that ends at `dx`, `dy`. */
  via: z.array(z.tuple([coord, coord])).max(6).optional(),
});

/**
 * The offsets (from the start) of a prop moving along a smooth curve through `via` to (`dx`, `dy`), at `steps` + 1 even parameter values.
 * Catmull-Rom through the start, the points and the end; the first is [0, 0] and the last is [dx, dy] exactly.
 */
export function pathOffsets(e: Pick<Effect, "dx" | "dy" | "via">, steps: number): [number, number][] {
  const pts: [number, number][] = [[0, 0], ...(e.via ?? []), [e.dx ?? 0, e.dy ?? 0]];
  const at = (i: number) => pts[Math.min(pts.length - 1, Math.max(0, i))];
  const out: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const u = (k / steps) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u)), t = u - i;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t);
    out.push(k === steps ? [pts[pts.length - 1][0], pts[pts.length - 1][1]] : [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

export type Reveal = z.infer<typeof RevealSchema>;
export type TextProp = z.infer<typeof TextPropSchema>;
export type ImageProp = z.infer<typeof ImagePropSchema>;
export type ShapeProp = z.infer<typeof ShapePropSchema>;
export type DrawingProp = z.infer<typeof DrawingPropSchema>;
export type Stroke = z.infer<typeof StrokeSchema>;
export type Prop = z.infer<typeof PropSchema>;

/** A text or image prop pinned to a screen corner. It is outside the diagram's own units, so the diagram's viewBox and layer skip it. */
export const isPinned = (p: Prop): p is Prop & { pin: Pin } => (p.kind === "text" || p.kind === "image") && !!p.pin;
export type Effect = z.infer<typeof EffectSchema>;

/** The effect kinds that make a prop appear. */
const APPEARS = new Set<EffectType>(["type", "pop", "show", "draw", "slide"]);

/** True for an effect that makes a prop appear (type, pop, show or draw on a prop, not on a diagram element). */
export const makesPropAppear = (e: Effect) => APPEARS.has(e.type) && !isElementTarget(e.target);

/** The length of a stroke's polyline in the drawing's own units. */
export const strokeLength = (s: Stroke) => s.points.reduce((n, p, i) => (i === 0 ? 0 : n + Math.hypot(p[0] - s.points[i - 1][0], p[1] - s.points[i - 1][1])), 0);

/** The total length of a drawing's lines in diagram units (through the box it is shown in). */
export const drawingLength = (d: DrawingProp): number => d.strokes.reduce((n, s) => n + strokeLength(s), 0) * Math.sqrt((d.w / d.vw) * (d.h / d.vh));

/** The pen speeds the slider offers: level 1 (slow) to 10 (fast), in diagram units per second. */
export const PEN_LEVELS = 10;
export const penSpeedOf = (level: number) => Math.round(30 * 1.55 ** (Math.min(PEN_LEVELS, Math.max(1, level)) - 1));
export const penLevelOf = (speed: number) => Math.min(PEN_LEVELS, Math.max(1, Math.round(1 + Math.log(speed / 30) / Math.log(1.55))));
export const DEFAULT_PEN_SPEED = penSpeedOf(5);

/** How long a pen takes for a drawing at a speed, between a fifth of a second and the longest effect. */
export const penTime = (d: DrawingProp, speed: number): number => Math.min(MAX_SECONDS, Math.max(0.2, Math.round((drawingLength(d) / speed) * 10) / 10));

/** The reveal styles a kind of prop can have (Phase 34). */
export const stylesFor = (kind: Prop["kind"]): readonly RevealStyle[] => (kind === "drawing" ? ["instant", "fade", "pop", "slide", "pen"] : kind === "text" ? ["instant", "fade", "pop", "slide", "type"] : ["instant", "fade", "pop", "slide"]);

const REVEAL_TYPE: Record<Exclude<RevealStyle, "instant">, EffectType> = { fade: "show", pop: "pop", slide: "slide", pen: "draw", type: "type" };
const REVEAL_SECONDS: Record<Exclude<RevealStyle, "instant">, number> = { fade: 0.8, pop: 0.8, slide: 0.8, pen: 1.5, type: 1.2 };

/** The effect a prop's reveal style stands for, or null for `instant`, no reveal, or a style that does not suit the prop. */
export function revealEffect(p: Prop): Effect | null {
  const r = p.reveal;
  if (!r || r.style === "instant" || !stylesFor(p.kind).includes(r.style)) return null;
  return {
    id: `reveal-${p.id}`,
    type: REVEAL_TYPE[r.style],
    target: p.id,
    timing: r.timing ?? "with",
    delay: r.delay ?? 0,
    duration: r.style === "pen" && p.kind === "drawing" ? (r.speed ? penTime(p, r.speed) : r.duration ?? penTime(p, DEFAULT_PEN_SPEED)) : r.duration ?? REVEAL_SECONDS[r.style],
    ...(r.trigger === "click" ? { trigger: "click" as const } : {}),
    ...(r.style === "pen" && r.showPen === false ? { showPen: false } : {}),
    ...(r.style === "slide" && r.dir ? { dir: r.dir } : {}),
  };
}

/**
 * The tree with every prop's reveal turned into the effect it stands for, placed first in the effects of the node that owns the prop.
 * Playback, the control strip and the tree read this, so a reveal needs no mechanism of its own and nothing written to the file. A
 * prop that belongs to no group has no moment to appear at, so its reveal does nothing. Returns the same object when no prop has one.
 */
export function withReveals<M extends { groups: readonly NodeLike[]; props?: readonly Prop[] }>(meta: M): M {
  const byId = new Map((meta.props ?? []).map((p) => [p.id, p]));
  if (![...byId.values()].some((p) => revealEffect(p))) return meta;
  const walk = <N extends NodeLike>(n: N): N => {
    const own = (n.props ?? []).flatMap((id) => {
      const p = byId.get(id);
      const e = p && revealEffect(p);
      return e ? [e] : [];
    });
    const children = n.children?.map((c) => walk(c));
    if (own.length === 0 && !children) return n;
    return { ...n, ...(own.length ? { effects: [...own, ...(n.effects ?? [])] } : {}), ...(children ? { children } : {}) };
  };
  return { ...meta, groups: meta.groups.map((g) => walk(g)) };
}

/** What the traversals need of a group or a subgroup (Phase 28): its effects, the props it owns, and its subgroups. */
export interface NodeLike {
  id?: string;
  effects?: readonly Effect[];
  props?: readonly string[];
  children?: readonly NodeLike[];
}

/** The effects of a node and then of its subgroups, depth first: the order they apply in. */
export function flattenEffects(n: NodeLike): Effect[] {
  return [...(n.effects ?? []), ...(n.children ?? []).flatMap(flattenEffects)];
}
/** The props a node owns and then those of its subgroups. */
export function flattenProps(n: NodeLike): string[] {
  return [...(n.props ?? []), ...(n.children ?? []).flatMap(flattenProps)];
}

interface HasEffects {
  groups: readonly NodeLike[];
  props?: readonly Prop[];
}

/** How motion effects have changed a prop by a step: where it has moved to, whether it is dimmed, what it says and its colour. */
export interface PropMods {
  dx: number;
  dy: number;
  dim: boolean;
  text?: string;
  color?: string;
  /** Size multiple set by a `scale` effect; absent is as drawn. */
  scale?: number;
  /** Angle in degrees and pivot (fractions of the prop's box) set by `rotate`. */
  rotate?: { deg: number; px: number; py: number };
  /** The fraction of the prop that shows, and the side it grows from, set by `fill`. */
  fill?: { value: number; dir: Direction };
  /** The colour of the line `strike` has drawn through the prop; absent is none. */
  strike?: string;
  /** Blur in pixels set by `blur`; absent or 0 is sharp. */
  blur?: number;
  /** The marks `encircle`, `stamp` and `mark` have drawn on the prop (absent: none). */
  encircle?: Mark;
  stamp?: Mark;
  mark?: Mark;
}

export interface Mark { form: MarkForm; color: string }

/** The spotlight at a step: everything outside the target prop is darkened by `strength` (0 to 1). */
export interface Spotlight { target: string; strength: number }
export const DEFAULT_STRIKE = "#E5484D";
export const DEFAULT_BLUR = 12;
export const DEFAULT_SPOTLIGHT = 0.7;
export const DEFAULT_SLIDE = 160;
const NO_MODS: ReadonlyMap<string, PropMods> = new Map();
const NO_TRAVEL: ReadonlyMap<string, string | undefined> = new Map();

export interface EffectState {
  /** Props on screen at this step. */
  shown: ReadonlySet<string>;
  /** Diagram elements an effect has hidden at this step (removed from the reveal by the caller). */
  hidden: ReadonlySet<string>;
  /** Props that motion effects have moved, dimmed, re-worded or re-coloured by this step. */
  mods: ReadonlyMap<string, PropMods>;
  /** Drawings a packet runs along from now on (it keeps running on later steps), with the packet's colour. */
  travel: ReadonlyMap<string, string | undefined>;
  /** The spotlight on at this step, or null. */
  spotlight: Spotlight | null;
}

/** The prop as a motion has left it: moved, re-worded or re-coloured (the dimming is opacity, which the caller applies). */
export function modifiedProp<P extends Prop>(p: P, m: PropMods | undefined): P {
  if (!m) return p;
  const moved = m.dx || m.dy ? { ...p, x: p.x + m.dx, y: p.y + m.dy } : p;
  if (moved.kind === "text") return { ...moved, ...(m.text !== undefined ? { text: m.text } : {}), ...(m.color ? { color: m.color } : {}) } as P;
  if (moved.kind === "shape" && m.color) return { ...moved, fill: m.color } as P;
  return moved as P;
}

/**
 * What the group tree has done by `step` (0 is before the first group). A prop that belongs to a group (or one of its subgroups)
 * appears when that group's step is reached. A prop that belongs to nothing is always on screen, unless an effect makes it appear
 * (then it starts hidden and appears at that effect, as before props could be owned). Effects apply in tree order, depth first, after
 * the group's props have appeared, so an effect that hides a prop of its own group wins. A diagram element is hidden by `hide` and
 * back by `show`.
 */
export function effectState(meta: HasEffects, step: number, fired?: ReadonlySet<string>): EffectState {
  const owned = new Set(meta.groups.flatMap(flattenProps));
  const appearing = new Set(meta.groups.flatMap(flattenEffects).filter((e) => APPEARS.has(e.type) && !isElementTarget(e.target)).map((e) => e.target));
  const shown = new Set((meta.props ?? []).map((p) => p.id).filter((id) => !owned.has(id) && !appearing.has(id)));
  const hidden = new Set<string>();
  const mods = new Map<string, PropMods>();
  const travel = new Map<string, string | undefined>();
  let spotlight: Spotlight | null = null;
  // A prop that a `fill` effect grows starts where the first of them starts (empty unless `from` says otherwise), before any step.
  for (const e of meta.groups.flatMap(flattenEffects)) {
    if (e.type !== "fill" || isElementTarget(e.target)) continue;
    const prior = mods.get(e.target);
    if (!prior?.fill) { const m = prior ?? { dx: 0, dy: 0, dim: false }; m.fill = { value: e.from ?? 0, dir: e.dir ?? "left" }; mods.set(e.target, m); }
  }
  const modOf = (id: string) => { let m = mods.get(id); if (!m) { m = { dx: 0, dy: 0, dim: false }; mods.set(id, m); } return m; };
  const last = Math.max(0, step) - 1;
  meta.groups.slice(0, Math.max(0, step)).forEach((g, gi) => {
    // On the current step a click effect waits for its click (`fired` undefined means everything has happened, as in the editor);
    // on earlier steps every effect has happened, the presenter having moved on.
    const waiting = (e: Effect) => fired !== undefined && gi === last && e.trigger === "click" && !fired.has(e.id);
    const all = flattenEffects(g);
    const held = new Set(all.filter((e) => waiting(e) && APPEARS.has(e.type) && !isElementTarget(e.target)).map((e) => e.target));
    flattenProps(g).filter((id) => !held.has(id)).forEach((id) => shown.add(id));
    for (const e of all) {
      if (waiting(e)) continue;
      if (isElementTarget(e.target)) {
        if (!APPEARS.has(e.type) && e.type !== "hide") continue; // motion effects work on props
        if (e.type === "hide") hidden.add(e.target);
        else hidden.delete(e.target);
      } else if (MOD_TYPES.has(e.type)) {
        const m = modOf(e.target);
        if (e.type === "move") { m.dx += e.dx ?? 0; m.dy += e.dy ?? 0; if (e.to === 0) shown.delete(e.target); } // `to: 0` also fades it out, so a panel can slide away and be gone
        else if (e.type === "dim") m.dim = true;
        else if (e.type === "undim") m.dim = false;
        else if (e.type === "settext" && e.text !== undefined) m.text = e.text;
        else if (e.type === "recolor" && e.color) m.color = e.color;
        else if (e.type === "scale" && e.scale !== undefined) m.scale = e.scale;
        else if (e.type === "count" && e.to !== undefined) m.text = countText(e, e.to);
        else if (e.type === "rotate" && e.to !== undefined) m.rotate = { deg: e.to, px: e.px ?? 0.5, py: e.py ?? 0.5 };
        else if (e.type === "fill" && e.to !== undefined) m.fill = { value: Math.min(1, Math.max(0, e.to)), dir: e.dir ?? m.fill?.dir ?? "left" };
        else if (e.type === "strike") { if ((e.to ?? 1) > 0) m.strike = e.color ?? DEFAULT_STRIKE; else delete m.strike; }
        else if (e.type === "blur") m.blur = e.to ?? DEFAULT_BLUR;
        else if (e.type === "encircle" || e.type === "stamp" || e.type === "mark") {
          if ((e.to ?? 1) <= 0) delete m[e.type];
          else { const form = e.form && (MARK_FORMS_OF[e.type] as readonly string[]).includes(e.form) ? e.form : MARK_FORMS_OF[e.type][0]; m[e.type] = { form, color: e.color ?? DEFAULT_MARK_COLOR[form] }; }
        }
      } else if (e.type === "travel") travel.set(e.target, e.color);
      else if (e.type === "spotlight") spotlight = (e.to ?? DEFAULT_SPOTLIGHT) > 0 ? { target: e.target, strength: Math.min(1, e.to ?? DEFAULT_SPOTLIGHT) } : null;
      else if (e.type === "pulse" || e.type === "camera") continue;
      else if (e.type === "hide") shown.delete(e.target);
      else shown.add(e.target);
    }
  });
  return { shown, hidden, mods: mods.size ? mods : NO_MODS, travel: travel.size ? travel : NO_TRAVEL, spotlight };
}

/** The effects to animate when the presentation moves forward onto `step` (1-based), in tree order; none for step 0. */
export const effectsAt = (meta: HasEffects, step: number): readonly Effect[] => (step >= 1 && meta.groups[step - 1] ? flattenEffects(meta.groups[step - 1]) : []);

/** The effects of `step` that start when it is reached: all but the ones that wait for a click. */
export const autoEffectsAt = (meta: HasEffects, step: number): readonly Effect[] => effectsAt(meta, step).filter((e) => e.trigger !== "click");

/** The visible set with the elements that effects hid taken out; null (everything) stays null. */
export function withoutHidden(visible: ReadonlySet<string> | null, hidden: ReadonlySet<string>): ReadonlySet<string> | null {
  if (!visible || hidden.size === 0) return visible;
  return new Set([...visible].filter((k) => !hidden.has(k)));
}

/** A problem with the effects of a presentation that the author should fix; none of them blocks playback. */
export interface EffectProblem {
  groupId: string;
  /** The group or subgroup that holds the effect. */
  nodeId: string;
  effectId: string;
  message: string;
}

/**
 * Effects that point at nothing: a prop id that does not exist, a diagram element that is not in the diagram, or a `type` on an
 * image. `elements` is the set of keys in the current diagram. Looks through every subgroup.
 */
export function effectProblems(meta: HasEffects & { groups: readonly (NodeLike & { id: string })[] }, elements: ReadonlySet<string>): EffectProblem[] {
  const props = new Map((meta.props ?? []).map((p) => [p.id, p]));
  const out: EffectProblem[] = [];
  const check = (groupId: string, n: NodeLike) => {
    for (const e of n.effects ?? []) {
      const add = (message: string) => out.push({ groupId, nodeId: n.id ?? groupId, effectId: e.id, message });
      if (isElementTarget(e.target)) {
        if (!elements.has(e.target)) add(`"${e.target}" is not in the diagram.`);
        else if (e.type !== "show" && e.type !== "hide") add(`${e.type} works on a prop, not on a diagram element.`);
      } else {
        const p = props.get(e.target);
        if (!p) add(`The prop "${e.target}" does not exist.`);
        else if (e.type === "type" && p.kind !== "text") add("Typing works on a text prop.");
        else if (e.type === "draw" && p.kind !== "drawing") add("Pen drawing works on a drawing.");
        else if (e.type === "settext" && p.kind !== "text") add("Changing the words works on a text prop.");
        else if (e.type === "recolor" && p.kind !== "text" && p.kind !== "shape") add("Changing the colour works on a text or a shape.");
        else if (e.type === "count" && p.kind !== "text") add("Counting works on a text prop.");
        else if (e.type === "count" && (e.from === undefined || e.to === undefined)) add("Counting needs a start and an end number.");
        else if (e.type === "scale" && e.scale === undefined) add("Scaling needs a size.");
        else if (e.type === "travel" && p.kind !== "drawing") add("A packet travels along a line (a drawing).");
        else if (e.type === "rotate" && e.to === undefined) add("Rotating needs an angle (to).");
        else if (e.type === "fill" && (e.to === undefined || e.to < 0 || e.to > 1)) add("Filling needs a fraction from 0 to 1 (to).");
        else if (e.type === "strike" && p.kind === "drawing") add("Striking works on a text, a shape or an image.");
        else if (e.via && e.type !== "move") add("Points to pass through (via) only work on a move.");
        else if (e.type === "mark" && p.kind !== "text") add("A marker or underline works on a text prop.");
        else if ((e.type === "encircle" || e.type === "stamp" || e.type === "mark") && e.form && !(MARK_FORMS_OF[e.type] as readonly string[]).includes(e.form)) add(`${e.type} takes the form ${MARK_FORMS_OF[e.type].join(" or ")}, not ${e.form}.`);
      }
    }
    n.children?.forEach((c) => check(groupId, c));
  };
  for (const g of meta.groups) check(g.id, g);
  return out;
}
