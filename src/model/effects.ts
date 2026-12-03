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

export const MAX_PROPS = 100;
export const MAX_EFFECTS_PER_GROUP = 50;
export const MAX_PROP_TEXT = 500;
export const MAX_SECONDS = 60;

/** Images are files in the presentation's assets folder; the name is checked so it cannot point outside it. */
export const IMAGE_FILE_RE = /^[A-Za-z0-9_-][A-Za-z0-9 _.-]{0,99}\.(png|jpe?g|gif|webp)$/i;

const coord = z.number().finite().min(-1e5).max(1e5);
const size = z.number().finite().min(1).max(1e5);
const propId = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "A prop id has letters, digits, - and _ only.");

export const REVEAL_STYLES = ["instant", "fade", "pop", "pen", "type"] as const;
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
});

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
});

export const MAX_STROKES = 100;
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
  })
  .refine((d) => d.strokes.reduce((n, s) => n + s.points.length, 0) <= MAX_DRAWING_POINTS, { message: `A drawing has at most ${MAX_DRAWING_POINTS} points in all.` });

export const PropSchema = z.discriminatedUnion("kind", [TextPropSchema, ImagePropSchema, DrawingPropSchema]);

export const EFFECT_TYPES = ["type", "pop", "show", "hide", "draw"] as const;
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
});

export type Reveal = z.infer<typeof RevealSchema>;
export type TextProp = z.infer<typeof TextPropSchema>;
export type ImageProp = z.infer<typeof ImagePropSchema>;
export type DrawingProp = z.infer<typeof DrawingPropSchema>;
export type Stroke = z.infer<typeof StrokeSchema>;
export type Prop = z.infer<typeof PropSchema>;
export type Effect = z.infer<typeof EffectSchema>;

/** The effect kinds that make a prop appear. */
const APPEARS = new Set<EffectType>(["type", "pop", "show", "draw"]);

/** True for an effect that makes a prop appear (type, pop, show or draw on a prop, not on a diagram element). */
export const makesPropAppear = (e: Effect) => APPEARS.has(e.type) && !isElementTarget(e.target);

/** The reveal styles a kind of prop can have (Phase 34). */
export const stylesFor = (kind: Prop["kind"]): readonly RevealStyle[] => (kind === "drawing" ? ["instant", "fade", "pop", "pen"] : kind === "text" ? ["instant", "fade", "pop", "type"] : ["instant", "fade", "pop"]);

const REVEAL_TYPE: Record<Exclude<RevealStyle, "instant">, EffectType> = { fade: "show", pop: "pop", pen: "draw", type: "type" };
const REVEAL_SECONDS: Record<Exclude<RevealStyle, "instant">, number> = { fade: 0.8, pop: 0.8, pen: 1.5, type: 1.2 };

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
    duration: r.duration ?? REVEAL_SECONDS[r.style],
    ...(r.trigger === "click" ? { trigger: "click" as const } : {}),
    ...(r.style === "pen" && r.showPen === false ? { showPen: false } : {}),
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

export interface EffectState {
  /** Props on screen at this step. */
  shown: ReadonlySet<string>;
  /** Diagram elements an effect has hidden at this step (removed from the reveal by the caller). */
  hidden: ReadonlySet<string>;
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
        if (e.type === "hide") hidden.add(e.target);
        else hidden.delete(e.target);
      } else if (e.type === "hide") shown.delete(e.target);
      else shown.add(e.target);
    }
  });
  return { shown, hidden };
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
        else if (e.type === "type" || e.type === "pop" || e.type === "draw") add(`${e.type} works on a prop, not on a diagram element.`);
      } else {
        const p = props.get(e.target);
        if (!p) add(`The prop "${e.target}" does not exist.`);
        else if (e.type === "type" && p.kind !== "text") add("Typing works on a text prop.");
        else if (e.type === "draw" && p.kind !== "drawing") add("Pen drawing works on a drawing.");
      }
    }
    n.children?.forEach((c) => check(groupId, c));
  };
  for (const g of meta.groups) check(g.id, g);
  return out;
}
