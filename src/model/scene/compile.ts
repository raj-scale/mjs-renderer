import { DEFAULT_BLUR, DEFAULT_SPOTLIGHT, EffectSchema, IMAGE_FILE_RE, PropSchema, type Effect, type Prop } from "../effects";
import type { Group } from "../presentation";
import { templateSvg, templateToMeta, type Template } from "../template";
import { SCENE_TITLE_ELEMENT } from "./frame";
import { parseScene, type SceneMove, type SceneSpec } from "./spec";

export const SCENE_CANVAS = { width: 1600, height: 900 };
export const DEFAULT_SCENE_BACKGROUND = "#0b1020";

const SECONDS: Record<string, number> = { move: 0.6, pulse: 0.6, recolor: 0.05, settext: 0.05, hide: 0.6, scale: 0.6, count: 1.2, camera: 1, rotate: 0.8, fill: 1, strike: 0.5, blur: 0.6, spotlight: 0.6, encircle: 0.7, stamp: 0.4, mark: 0.7 };
const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

export type CompiledScene = { svg: string; props: Prop[]; groups: Group[]; assets: string[]; warnings: string[] };

/** Turns a checked scene into a background SVG, props, and one group per beat. Pure: no files. Returns errors (plain sentences) when it cannot. */
export function compileScene(raw: unknown, template?: Template): { scene: CompiledScene; errors?: undefined } | { scene?: undefined; errors: string[] } {
  const parsed = parseScene(raw);
  if (!parsed.spec) return { errors: parsed.errors };
  const spec: SceneSpec = parsed.spec;
  const errors: string[] = [];

  if (template) {
    if (!template.diagram) errors.push("This template has no content area. Add a `diagram:` entry with x, y, w and h to its template.yaml.");
    if (template.elements[SCENE_TITLE_ELEMENT]?.kind !== "text") errors.push(`This template has no text element called "${SCENE_TITLE_ELEMENT}", so the slide would have no title.`);
    if (!spec.title) errors.push("The slide needs a title: put \"title\" in the spec.");
    if (spec.layers.some((l) => l.id === SCENE_TITLE_ELEMENT)) errors.push(`A layer cannot be called "${SCENE_TITLE_ELEMENT}": the template's title has that id.`);
    if (errors.length) return { errors };
  }
  const area = template?.diagram ?? { x: 0, y: 0, w: SCENE_CANVAS.width, h: SCENE_CANVAS.height };
  const bg = template ? template.canvas.background : spec.background ?? DEFAULT_SCENE_BACKGROUND;
  const { width, height } = template ? template.canvas : SCENE_CANVAS;
  const svg = template ? templateSvg(template) : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect x="0" y="0" width="${width}" height="${height}" fill="${bg}"/></svg>\n`;

  const warnings: string[] = [];
  const entering = new Map<string, { beat: number; move: Extract<SceneMove, { do: "enter" }>; at: number }>();
  spec.beats.forEach((b, bi) => b.moves.forEach((m, mi) => { if (m.do === "enter") entering.set(m.layer, { beat: bi, move: m, at: mi * (b.stagger ?? 0) }); }));

  // a layer swapped in takes the place of the one it replaces (centred on it, when both have a size), unless it says to keep its own
  const takesPlace = new Map<string, { x: number; y: number }>();
  const byId = new Map(spec.layers.map((l) => [l.id, l]));
  for (const b of spec.beats) for (const m of b.moves) {
    if (m.do !== "swap" || m.keepPosition) continue;
    const a = byId.get(m.layer), n = byId.get(m.with);
    if (!a || !n) continue;
    takesPlace.set(n.id, { x: a.x + ("w" in a && "w" in n && a.w && n.w ? (a.w - n.w) / 2 : 0), y: a.y + ("h" in a && "h" in n && a.h && n.h ? (a.h - n.h) / 2 : 0) });
  }

  const props: Prop[] = [];
  const assets = new Set<string>();
  for (const l of spec.layers) {
    const { kind, ...rest } = l;
    const at = takesPlace.get(l.id);
    const enter = entering.get(l.id);
    const reveal = enter ? { style: enter.move.how, ...(enter.move.how === "slide" && enter.move.dir ? { dir: enter.move.dir } : {}), ...(enter.move.after ? { timing: "after" as const } : {}), delay: (enter.move.delay ?? 0) + enter.at, ...(enter.move.duration ? { duration: enter.move.duration } : {}) } : undefined;
    if (reveal && !reveal.delay) delete (reveal as { delay?: number }).delay;
    if (l.x < 0 || l.y < 0 || ("w" in l && l.x + (l.w ?? 0) > area.w) || ("h" in l && l.y + l.h > area.h)) warnings.push(`Layer "${l.id}" reaches past the ${area.w}x${area.h} ${template ? "content area" : "canvas"}.`);
    if (l.kind === "image") {
      if (!IMAGE_FILE_RE.test(l.asset)) { errors.push(`Image layer "${l.id}": "${l.asset}" has no folder-free file name; run it through dp new-scene-slide so it is copied into the slide.`); continue; }
      assets.add(l.asset);
    }
    props.push(PropSchema.parse({ ...rest, kind, x: (at?.x ?? l.x) + area.x, y: (at?.y ?? l.y) + area.y, ...(reveal ? { reveal } : {}) }));
  }
  if (errors.length) return { errors };
  if (template) {
    // the template's own elements (the pinned title) come first, with the title filled in; they belong to no group, so they are always on screen
    props.unshift(...(templateToMeta(template).props ?? []).map((p) => (p.id === SCENE_TITLE_ELEMENT && p.kind === "text" ? { ...p, text: spec.title! } : p)));
  } else if (spec.title) {
    const dark = luminance(bg) < 0.5;
    props.push(PropSchema.parse({ id: "title", kind: "text", text: spec.title, x: 0, y: 0, fontSize: 60, bold: true, font: "serif", color: dark ? "#ffffff" : "#111111", w: 1000, pin: { corner: "tl", inset: 3.9, size: 3.75 } }));
  }

  const groups: Group[] = spec.beats.map((b, bi) => {
    const own = spec.layers.filter((l) => entering.get(l.id)?.beat === bi).map((l) => l.id);
    const effects: Effect[] = [];
    b.moves.forEach((m, mi) => {
      if (m.do === "enter") return;
      const when = { timing: m.after ? "after" : "with", delay: (m.delay ?? 0) + mi * (b.stagger ?? 0), duration: m.duration ?? 0.6 } as const;
      if (m.do === "swap") {
        effects.push(EffectSchema.parse({ id: `b${bi + 1}-${mi + 1}-swap-out`, type: "hide", target: m.layer, ...when }), EffectSchema.parse({ id: `b${bi + 1}-${mi + 1}-swap-in`, type: "show", target: m.with, ...when }));
        return;
      }
      if (m.do === "uncover") {
        const l = byId.get(m.layer), dir = m.dir ?? "right";
        const size = l && "w" in l && "h" in l ? (dir === "left" || dir === "right" ? l.w : l.h) + 60 : 400;
        const d = dir === "right" ? { dx: size } : dir === "left" ? { dx: -size } : dir === "top" ? { dy: -size } : { dy: size };
        effects.push(EffectSchema.parse({ id: `b${bi + 1}-${mi + 1}-uncover`, type: "move", target: m.layer, ...when, ...(m.click === false ? {} : { trigger: "click" }), ...d, to: 0 }));
        return;
      }
      const type = ({ exit: "hide", move: "move", highlight: "pulse", dim: "dim", undim: "undim", recolor: "recolor", text: "settext", scale: "scale", count: "count", camera: "camera", rotate: "rotate", fill: "fill", strike: "strike", blur: "blur", spotlight: "spotlight", encircle: "encircle", stamp: "stamp", mark: "mark" } as Record<string, Effect["type"]>)[m.do];
      effects.push(EffectSchema.parse({
        id: `b${bi + 1}-${mi + 1}-${m.do}`, type, target: m.layer, timing: m.after ? "after" : "with",
        delay: (m.delay ?? 0) + mi * (b.stagger ?? 0), duration: m.duration ?? SECONDS[type] ?? 0.8,
        ...(m.do === "move" ? { dx: m.dx, dy: m.dy, ...(m.via?.length ? { via: m.via } : {}) } : {}), ...(m.do === "text" ? { text: m.text } : {}),
        ...(m.do === "scale" ? { scale: m.to } : {}), ...(m.do === "camera" ? { scale: m.zoom ?? 1 } : {}),
        ...(m.do === "count" ? { from: m.from, to: m.to, ...(m.text ? { text: m.text } : {}), ...(m.decimals !== undefined ? { decimals: m.decimals } : {}) } : {}),
        ...(m.do === "rotate" ? { to: m.to, ...(m.px !== undefined ? { px: m.px } : {}), ...(m.py !== undefined ? { py: m.py } : {}) } : {}),
        ...(m.do === "fill" ? { to: m.to, ...(m.start !== undefined ? { from: m.start } : {}), ...(m.from ? { dir: m.from } : {}) } : {}),
        ...(m.do === "strike" ? { to: m.off ? 0 : 1, ...(m.color ? { color: m.color } : {}) } : {}),
        ...((m.do === "encircle" || m.do === "stamp" || m.do === "mark") ? { to: m.off ? 0 : 1, ...(m.form ? { form: m.form } : {}), ...(m.color ? { color: m.color } : {}) } : {}),
        ...(m.do === "blur" ? { to: m.amount ?? DEFAULT_BLUR } : {}),
        ...(m.do === "spotlight" ? { to: m.strength ?? DEFAULT_SPOTLIGHT } : {}),
        ...("ease" in m && m.ease ? { ease: m.ease } : {}),
        ...((m.do === "recolor" || m.do === "highlight") && m.color ? { color: m.color } : {}),
      }));
    });
    return { id: String(bi + 1), name: b.name, notes: b.narration ?? "", elements: [], props: own, ...(effects.length ? { effects } : {}) } as Group;
  });
  return { scene: { svg, props, groups, assets: [...assets], warnings } };
}
