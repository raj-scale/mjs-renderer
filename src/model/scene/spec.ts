import { z } from "zod";
import { DIRECTIONS, IMAGE_FILE_RE, SHAPE_FORMS } from "../effects";

/**
 * Scene spec (Phase 58, DESIGN.md section 37): what an AI writes to describe an animated scene.
 * Layers are the things on the canvas; beats are the steps, each a list of moves from a closed vocabulary.
 * A layer that no beat enters is always visible (Group 0); a layer a beat enters is hidden until then.
 */
export const MAX_LAYERS = 60;
export const MAX_BEATS = 40;
export const MAX_MOVES_PER_BEAT = 20;

const num = z.number().finite().min(-1e5).max(1e5);
const dim = z.number().finite().min(1).max(1e5);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1a2b3c.");
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "An id has letters, digits, - and _ only.");
const secs = z.number().finite().min(0).max(60);

const layerBase = { id, x: num, y: num };

export const SceneLayerSchema = z.discriminatedUnion("kind", [
  z.object({
    ...layerBase, kind: z.literal("image"),
    /** An image from the project's image library, as `dp images` prints it. `dp new-scene-slide` copies it into the slide and the layer then holds just the file name. */
    asset: z.string().max(200).refine((a) => IMAGE_FILE_RE.test(a.split("/").pop() ?? ""), "Use a png, jpeg, gif or webp image, as listed by `dp images` (a library path like images/tech-logos/aws.png is fine)."),
    w: dim, h: dim, alt: z.string().max(200).default(""),
  }),
  z.object({
    ...layerBase, kind: z.literal("text"),
    text: z.string().min(1).max(500),
    fontSize: z.number().finite().min(4).max(500).default(32),
    color: hex.default("#ffffff"), bold: z.boolean().optional(),
    font: z.enum(["serif", "mono"]).optional(), w: dim.optional(), align: z.enum(["left", "center", "right"]).optional(),
  }),
  z.object({
    ...layerBase, kind: z.literal("shape"),
    form: z.enum(SHAPE_FORMS).default("rect"),
    w: dim, h: dim, fill: hex.default("#ffffff"), stroke: hex.optional(), radius: z.number().finite().min(0).max(1e4).optional(),
    opacity: z.number().finite().min(0).max(1).optional(),
  }),
]);
export type SceneLayer = z.infer<typeof SceneLayerSchema>;

const timing = { delay: secs.optional(), duration: secs.min(0.05).optional(), after: z.boolean().optional(), ease: z.enum(["smooth", "linear", "snap", "spring"]).optional() };

/** The closed move vocabulary. `scale` multiplies a layer's size, `count` rolls a number in a text layer, `camera` flies the view to a layer (`zoom` is a multiple of the whole-slide view; 1 or absent is the wide shot). */
export const SCENE_MOVES = ["enter", "exit", "move", "scale", "highlight", "dim", "undim", "recolor", "text", "count", "camera", "rotate", "fill", "strike", "blur", "spotlight", "encircle", "stamp", "mark", "swap", "uncover"] as const;
export const SceneMoveSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("enter"), layer: id, how: z.enum(["fade", "pop", "slide", "type"]).default("fade"), dir: z.enum(DIRECTIONS).optional(), ...timing }),
  z.object({ do: z.literal("exit"), layer: id, ...timing }),
  z.object({ do: z.literal("move"), layer: id, dx: num.default(0), dy: num.default(0), via: z.array(z.tuple([num, num])).max(6).optional(), ...timing }),
  z.object({ do: z.literal("scale"), layer: id, to: z.number().finite().min(0.1).max(10), ...timing }),
  z.object({ do: z.literal("highlight"), layer: id, color: hex.optional(), ...timing }),
  z.object({ do: z.literal("dim"), layer: id, ...timing }),
  z.object({ do: z.literal("undim"), layer: id, ...timing }),
  z.object({ do: z.literal("recolor"), layer: id, color: hex, ...timing }),
  z.object({ do: z.literal("text"), layer: id, text: z.string().max(500), ...timing }),
  /** `text` is an optional template such as "${n}M" or "{n}%"; the layer's own text is replaced by the counting number. */
  z.object({ do: z.literal("count"), layer: id, from: num, to: num, text: z.string().max(100).refine((t) => t.includes("{n}"), "Put {n} where the number goes.").optional(), decimals: z.number().int().min(0).max(6).optional(), ...timing }),
  z.object({ do: z.literal("camera"), layer: id, zoom: z.number().finite().min(0.25).max(4).optional(), ...timing }),
  /** `to` is the angle in degrees, clockwise, absolute; `px` and `py` the pivot as fractions of the layer's box (0.5 is the centre). */
  z.object({ do: z.literal("rotate"), layer: id, to: z.number().finite().min(-3600).max(3600), px: z.number().min(0).max(1).optional(), py: z.number().min(0).max(1).optional(), ...timing }),
  /** Shows `to` (0 to 1) of the layer, growing from the edge `from` (default left); the layer starts at `start` (default 0). */
  z.object({ do: z.literal("fill"), layer: id, to: z.number().finite().min(0).max(1), start: z.number().finite().min(0).max(1).optional(), from: z.enum(DIRECTIONS).optional(), ...timing }),
  /** A line through a text, shape or image; `off: true` takes it away again. */
  z.object({ do: z.literal("strike"), layer: id, color: hex.optional(), off: z.boolean().optional(), ...timing }),
  /** Blurs the layer by `amount` pixels (default 12); `amount: 0` makes it sharp. */
  z.object({ do: z.literal("blur"), layer: id, amount: z.number().finite().min(0).max(60).optional(), ...timing }),
  /** `layer` crossfades into `with`, which takes its place (centred on it unless `keepPosition`). `with` is entered by no beat; the swap shows it. */
  z.object({ do: z.literal("swap"), layer: id, with: id, keepPosition: z.boolean().optional(), ...timing }),
  /** A panel layer slides away to the side `dir` names (default right), on the next click unless `click` is false. Put the panel over what it hides, entered earlier. */
  z.object({ do: z.literal("uncover"), layer: id, dir: z.enum(DIRECTIONS).optional(), click: z.boolean().optional(), ...timing }),
  /** A ring or box round the layer; `off: true` takes it away. */
  z.object({ do: z.literal("encircle"), layer: id, form: z.enum(["ring", "box"]).optional(), color: hex.optional(), off: z.boolean().optional(), ...timing }),
  /** A check or cross dropped on the layer's top-right corner; `off: true` takes it away. */
  z.object({ do: z.literal("stamp"), layer: id, form: z.enum(["check", "cross"]).optional(), color: hex.optional(), off: z.boolean().optional(), ...timing }),
  /** A marker behind a text layer, or an underline beneath it; `off: true` takes it away. */
  z.object({ do: z.literal("mark"), layer: id, form: z.enum(["marker", "underline"]).optional(), color: hex.optional(), off: z.boolean().optional(), ...timing }),
  /** Darkens everything but the layer, by `strength` (0 to 1, default 0.7); `strength: 0` switches it off. */
  z.object({ do: z.literal("spotlight"), layer: id, strength: z.number().finite().min(0).max(1).optional(), ...timing }),
]);
export type SceneMove = z.infer<typeof SceneMoveSchema>;

export const SceneBeatSchema = z.object({
  name: z.string().min(1).max(60),
  /** What the instructor says at this step. */
  narration: z.string().max(2000).optional(),
  /** `stagger`: seconds between one move and the next in this beat (0 = together). */
  stagger: secs.optional(),
  moves: z.array(SceneMoveSchema).min(1).max(MAX_MOVES_PER_BEAT),
});
export type SceneBeat = z.infer<typeof SceneBeatSchema>;

export const SceneSpecSchema = z.object({
  title: z.string().max(80).optional(),
  background: hex.optional(),
  layers: z.array(SceneLayerSchema).min(1).max(MAX_LAYERS),
  beats: z.array(SceneBeatSchema).min(1).max(MAX_BEATS),
});
export type SceneSpec = z.infer<typeof SceneSpecSchema>;

const needs = (m: SceneMove): string[] => (m.do === "text" || m.do === "count" ? ["text"] : m.do === "recolor" ? ["text", "shape"] : m.do === "strike" ? ["text", "shape", "image"] : m.do === "mark" ? ["text"] : []);

/** Cross-checks the spec beyond its shape; returns plain sentences for the AI to fix, empty when fine. */
export function checkScene(spec: SceneSpec): string[] {
  const out: string[] = [];
  const kinds = new Map<string, SceneLayer["kind"]>();
  for (const l of spec.layers) {
    if (kinds.has(l.id)) out.push(`Layer id "${l.id}" is used twice.`);
    kinds.set(l.id, l.kind);
  }
  const entered = new Set<string>();
  const swapped = new Set<string>();
  spec.beats.forEach((b, i) => b.moves.forEach((m) => {
    const where = `Beat ${i + 1} "${b.name}"`;
    const kind = kinds.get(m.layer);
    if (!kind) { out.push(`${where}: ${m.do} names layer "${m.layer}", which does not exist.`); return; }
    if (m.do === "enter") {
      if (entered.has(m.layer)) out.push(`${where}: layer "${m.layer}" is entered more than once.`);
      entered.add(m.layer);
      if (m.how === "type" && kind !== "text") out.push(`${where}: "type" only works on text layers ("${m.layer}" is ${kind}).`);
    }
    if (m.do === "swap") {
      const w = kinds.get(m.with);
      if (!w) out.push(`${where}: swap names layer "${m.with}", which does not exist.`);
      else if (m.with === m.layer) out.push(`${where}: a layer cannot swap with itself.`);
      else if (swapped.has(m.with)) out.push(`${where}: layer "${m.with}" is swapped in twice.`);
      swapped.add(m.with);
    }
    if (m.do === "uncover" && kind === "text") out.push(`${where}: uncover slides a shape or image panel away ("${m.layer}" is text).`);
    const ok = needs(m);
    if (ok.length && !ok.includes(kind)) out.push(`${where}: ${m.do} needs a ${ok.join(" or ")} layer ("${m.layer}" is ${kind}).`);
  }));
  for (const w of swapped) if (entered.has(w)) out.push(`Layer "${w}" is swapped in, so no beat may also enter it.`);
  return out.filter(Boolean);
}

/** Parses and checks a spec: `{ spec }` or `{ errors }`. */
export function parseScene(raw: unknown): { spec: SceneSpec; errors?: undefined } | { spec?: undefined; errors: string[] } {
  const r = SceneSpecSchema.safeParse(raw);
  if (!r.success) return { errors: r.error.issues.map((i) => `${i.path.join(".") || "spec"}: ${i.message}`) };
  const errors = checkScene(r.data);
  return errors.length ? { errors } : { spec: r.data };
}
