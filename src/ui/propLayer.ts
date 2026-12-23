import { DEFAULT_SLIDE, pathOffsets, countText, easingCss, type Direction, type Effect, type Spotlight, type Prop, type PropMods, type ShapeForm } from "../model/effects";
import { DIM_LEVEL, isElementTarget, isPinned, modifiedProp, shapePoints } from "../model/effects";
import { curveD, pathD } from "../model/drawing";
import { strokeLength } from "../model/drawingProp";
import { estimateWidth, linesOf } from "../model/textWrap";

const NS = "http://www.w3.org/2000/svg";
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Fraunces, Georgia, Gelasio, "Times New Roman", serif';
const MONO = '"JetBrains Mono", "DejaVu Sans Mono", Menlo, monospace';
/** The font stack of a text prop: sans unless it says serif or mono. */
export const fontOf = (p: { font?: "serif" | "mono" }): string => (p.font === "serif" ? SERIF : p.font === "mono" ? MONO : FONT);

/** Everything the layer needs to draw the props of one step. */
export interface EffectView {
  props: readonly Prop[];
  /** Image prop asset name to a URL the browser can show (an object URL made from the image's bytes). */
  urls: Readonly<Record<string, string>>;
  /** Props on screen at this step. */
  shown: ReadonlySet<string>;
  /** The effects to animate because the presentation just moved forward onto this step, or null to just show the state. */
  arriving: readonly Effect[] | null;
  /** Changes on each arrival, so the same step reached twice animates twice. */
  token: number;
  /** How long the group's own reveal takes, which an "after" effect waits for. */
  revealMs: number;
  /** When each automatic effect of the step starts, in ms from the group's arrival, from the group tree's timing (`scheduleEffects`). An effect not listed starts by its own timing and delay (a click effect counts from its click). */
  startAt?: ReadonlyMap<string, number>;
  /** How motion effects have changed props by this step, and by the one before it (so an arriving effect can show the way from one to the other). */
  mods?: ReadonlyMap<string, PropMods>;
  prevMods?: ReadonlyMap<string, PropMods>;
  /** The spotlight on at this step and at the one before (null: none). */
  spotlight?: Spotlight | null;
  prevSpotlight?: Spotlight | null;
  /** Drawings a packet keeps running along, with the packet's colour. */
  travel?: ReadonlyMap<string, string | undefined>;
  /** In the editor a prop that is not on screen at the previewed step is drawn faint (this opacity) so it can still be placed. Absent: not drawn. */
  ghost?: number;
}

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fills a text element with its lines, one tspan per line. Text is set as text content only, never as markup. */
function setLines(el: SVGTextElement, lines: readonly string[], x: number, size: number) {
  el.replaceChildren();
  lines.forEach((line, i) => {
    const t = document.createElementNS(NS, "tspan");
    t.setAttribute("x", String(x));
    t.setAttribute("dy", i === 0 ? "0" : String(size * 1.25));
    t.textContent = line === "" ? "\u200b" : line;
    el.append(t);
  });
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** A text's width as the browser draws it, or an estimate where nothing can be measured (a test's DOM). */
function measurer(size: number, bold: boolean): (s: string) => number {
  if (measureCtx === undefined) {
    try { measureCtx = document.createElement("canvas").getContext("2d"); } catch { measureCtx = null; }
  }
  const ctx = measureCtx;
  if (!ctx) return (s) => estimateWidth(s, size, bold);
  ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  return (s) => ctx.measureText(s).width;
}

/** The lines a text prop is drawn in, wrapped to its width when it has one. */
export const textLines = (p: Extract<Prop, { kind: "text" }>) => linesOf(p, p.w ? measurer(p.fontSize, !!p.bold) : undefined);

function rectEl(x: number, y: number, w: number, h: number, form: ShapeForm, radius: number, fill: string, points?: readonly (readonly [number, number])[]): SVGElement {
  const corners = shapePoints(form, points);
  if (corners) {
    const poly = document.createElementNS(NS, "polygon");
    poly.setAttribute("points", corners.map(([px, py]) => `${Math.round((x + px * w) * 100) / 100},${Math.round((y + py * h) * 100) / 100}`).join(" "));
    poly.setAttribute("fill", fill);
    poly.setAttribute("stroke-linejoin", "round");
    return poly;
  }
  if (form === "ellipse") {
    const e = document.createElementNS(NS, "ellipse");
    e.setAttribute("cx", String(x + w / 2));
    e.setAttribute("cy", String(y + h / 2));
    e.setAttribute("rx", String(w / 2));
    e.setAttribute("ry", String(h / 2));
    e.setAttribute("fill", fill);
    return e;
  }
  const r = document.createElementNS(NS, "rect");
  for (const [k, v] of [["x", x], ["y", y], ["width", w], ["height", h]] as const) r.setAttribute(k, String(v));
  if (radius > 0) { r.setAttribute("rx", String(radius)); r.setAttribute("ry", String(radius)); }
  r.setAttribute("fill", fill);
  return r;
}

export function drawProp(prop: Prop, urls: Readonly<Record<string, string>>): SVGGElement {
  const g = document.createElementNS(NS, "g") as SVGGElement;
  g.setAttribute("data-prop-id", prop.id);
  g.style.transformBox = "fill-box";
  g.style.transformOrigin = "center";
  if (prop.kind === "text") {
    const t = document.createElementNS(NS, "text") as SVGTextElement;
    t.setAttribute("x", String(prop.x));
    t.setAttribute("y", String(prop.y));
    t.setAttribute("font-size", String(prop.fontSize));
    t.setAttribute("font-family", fontOf(prop));
    t.setAttribute("font-weight", prop.bold ? "700" : "400");
    t.setAttribute("fill", prop.color);
    t.setAttribute("dominant-baseline", "hanging");
    t.style.whiteSpace = "pre";
    const anchorX = prop.w && prop.align === "center" ? prop.x + prop.w / 2 : prop.w && prop.align === "right" ? prop.x + prop.w : prop.x;
    if (prop.w && prop.align && prop.align !== "left") t.setAttribute("text-anchor", prop.align === "center" ? "middle" : "end");
    t.setAttribute("x", String(anchorX));
    setLines(t, textLines(prop), anchorX, prop.fontSize);
    g.append(t);
  } else if (prop.kind === "shape") {
    const radius = prop.radius ?? 0;
    if (prop.shadow) g.append(rectEl(prop.x + prop.shadow.dx, prop.y + prop.shadow.dy, prop.w, prop.h, prop.form, radius, prop.shadow.color, prop.points));
    const el = rectEl(prop.x, prop.y, prop.w, prop.h, prop.form, radius, prop.fill, prop.points);
    if (prop.stroke) { el.setAttribute("stroke", prop.stroke); el.setAttribute("stroke-width", String(prop.strokeWidth ?? 1)); }
    g.append(el);
    if (prop.opacity !== undefined) g.style.opacity = String(prop.opacity);
    if (prop.alt) { g.setAttribute("role", "img"); g.setAttribute("aria-label", prop.alt); }
  } else if (prop.kind === "drawing") {
    // the strokes are in the drawing's own space; a transform scales them into the box (a plain group, not a nested <svg>, so
    // nothing that looks for "the diagram's svg" ever finds a second one)
    const box = document.createElementNS(NS, "g");
    box.setAttribute("transform", `translate(${prop.x} ${prop.y}) scale(${prop.w / prop.vw} ${prop.h / prop.vh})`);
    for (const s of prop.strokes) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", prop.smooth ? curveD(s.points) : pathD(s.points));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", s.color);
      path.setAttribute("stroke-width", String(s.width));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("pathLength", "1");
      // the path is `pathLength=1` (the pen effect needs it), so a dash given in the drawing's own units is divided by the stroke's length
      if (prop.dash) path.setAttribute("stroke-dasharray", prop.dash.map((d) => Math.round((d / Math.max(strokeLength(s), 0.001)) * 1e5) / 1e5).join(" "));
      box.append(path);
    }
    const last = prop.arrow ? prop.strokes[prop.strokes.length - 1] : undefined;
    if (last && last.points.length >= 2) {
      // an arrowhead on the end of the last stroke, in the stroke's colour, pointing the way the line was going
      const [x1, y1] = last.points[last.points.length - 2], [x2, y2] = last.points[last.points.length - 1];
      const a = Math.atan2(y2 - y1, x2 - x1), len = Math.max(8, last.width * 4), half = len * 0.55;
      const head = document.createElementNS(NS, "path");
      head.setAttribute("d", `M${x2} ${y2}L${x2 - len * Math.cos(a) + half * Math.sin(a)} ${y2 - len * Math.sin(a) - half * Math.cos(a)}L${x2 - len * Math.cos(a) - half * Math.sin(a)} ${y2 - len * Math.sin(a) + half * Math.cos(a)}Z`);
      head.setAttribute("fill", last.color);
      head.setAttribute("data-dp-arrowhead", "");
      box.append(head);
    }
    g.setAttribute("role", "img");
    if (prop.alt) g.setAttribute("aria-label", prop.alt);
    g.append(box);
  } else {
    const img = document.createElementNS(NS, "image");
    const url = urls[prop.asset];
    if (url) img.setAttribute("href", url);
    for (const [k, v] of [["x", prop.x], ["y", prop.y], ["width", prop.w], ["height", prop.h]] as const) img.setAttribute(k, String(v));
    img.setAttribute("preserveAspectRatio", "xMidYMid meet");
    g.setAttribute("role", "img");
    if (prop.alt) g.setAttribute("aria-label", prop.alt);
    g.append(img);
  }
  return g;
}

const PAUSE_MS = 120; // the pen lifts for this long between two strokes

/**
 * The pen drawing effect: the strokes are drawn one after the other, each in proportion to its length, and a small pen follows
 * the tip. Each path is `pathLength=1`, so a dash offset from 1 to 0 draws it. The finished drawing is already in place; the
 * animations only decorate the way there (`fill: backwards` keeps each stroke hidden until its turn).
 */
function penDraw(g: SVGGElement, prop: Extract<Prop, { kind: "drawing" }>, o: { delay: number; duration: number; showPen: boolean } /* both in milliseconds */, animations: Animation[], frames: number[]) {
  const paths = [...g.querySelectorAll("path")] as SVGPathElement[];
  if (paths.length === 0) return;
  const lengths = prop.strokes.map((s) => Math.max(strokeLength(s), 0.001));
  const total = lengths.reduce((a, b) => a + b, 0);
  const pause = paths.length > 1 ? Math.min(PAUSE_MS, o.duration / (4 * (paths.length - 1))) : 0;
  const drawMs = Math.max(1, o.duration - pause * (paths.length - 1));
  const slots: { start: number; ms: number }[] = [];
  let at = 0;
  lengths.forEach((len, i) => {
    const ms = (drawMs * len) / total;
    slots.push({ start: at, ms });
    at += ms + pause;
    const path = paths[i];
    path.style.strokeDasharray = "1 1";
    animations.push(path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: Math.max(1, ms), delay: o.delay + slots[i].start, easing: "linear", fill: "backwards" }));
  });
  if (!o.showPen) return;

  // the pen: a tilted nib with its tip at the origin, in the colour of the stroke being drawn
  const pen = document.createElementNS(NS, "g");
  pen.setAttribute("data-dp-pen", "");
  pen.style.opacity = "0";
  pen.style.pointerEvents = "none";
  const size = Math.max(10, Math.min(36, Math.max(prop.w, prop.h) * 0.08));
  // the pen picture (public/pen.png, 512px, tip at its bottom-left corner), sized so its tip sits exactly on the origin
  const px = size * 2;
  const body = document.createElementNS(NS, "image");
  body.setAttribute("href", "/pen.png");
  body.setAttribute("width", String(px));
  body.setAttribute("height", String(px));
  body.setAttribute("x", String(-px * 0.016));
  body.setAttribute("y", String(-px * 0.984));
  // the tip (the white triangle in the picture) takes the colour of the stroke being drawn
  const tip = document.createElementNS(NS, "polygon");
  tip.setAttribute("points", [[70, 398], [110, 433], [15, 498]].map(([x, y]) => `${(x / 512 - 0.016) * px},${(y / 512 - 0.984) * px}`).join(" "));
  pen.append(body, tip);
  g.append(pen);
  const toBox = (p: DOMPoint) => [prop.x + (p.x * prop.w) / prop.vw, prop.y + (p.y * prop.h) / prop.vh] as const;
  const at01 = (i: number, f: number) => toBox(paths[i].getPointAtLength(lengthOf(paths[i]) * f));
  const lengthOf = (p: SVGPathElement) => p.getTotalLength();
  const first = at01(0, 0);
  pen.setAttribute("transform", `translate(${first[0]} ${first[1]})`); // parked at the first point so it never stretches the prop's box
  const t0 = performance.now() + o.delay;
  const end = o.duration;
  const tick = (now: number) => {
    const t = now - t0;
    if (t < 0) {
      pen.style.opacity = "0";
    } else if (t >= end) {
      pen.remove(); // done: the pen leaves and takes its place in the box with it
      return;
    } else {
      // the stroke being drawn, or the gap after it (the pen travels to the next stroke's start)
      let i = slots.findIndex((s, k) => t < s.start + s.ms + (k === slots.length - 1 ? 0 : pause));
      if (i < 0) i = slots.length - 1;
      const s = slots[i];
      let pos: readonly [number, number];
      if (t <= s.start + s.ms) {
        pos = at01(i, Math.min(1, Math.max(0, (t - s.start) / s.ms)));
        tip.setAttribute("fill", prop.strokes[i].color);
      } else {
        const a = at01(i, 1), b = at01(i + 1, 0), f = (t - s.start - s.ms) / Math.max(1, pause);
        pos = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      }
      pen.setAttribute("transform", `translate(${pos[0]} ${pos[1]})`);
      pen.style.opacity = "1";
    }
    frames.push(requestAnimationFrame(tick));
  };
  frames.push(requestAnimationFrame(tick));
}

/**
 * Draws the props into the diagram's own SVG (so they are in diagram units and follow pan and zoom) and, when `animate`,
 * plays the arriving effects. The end state is always set first; an animation only decorates the way there, so cancelling it
 * (the next step comes quickly) leaves the right picture. Returns the cleanup, which cancels everything and removes the layer.
 */
/** How opaque a shown prop is: a shape can be see-through (a glow), every other prop is solid. */
const ownOpacity = (p: object): number => (p as { opacity?: number }).opacity ?? 1;

/** A prop's size multiple, about its own centre (the individual `scale` property, so it composes with a move's transform). */
function setScale(g: SVGGElement, k: number) {
  g.style.transformBox = "fill-box";
  g.style.transformOrigin = "center";
  g.style.scale = String(k);
}

/** The clip that shows `v` (0 to 1) of a prop, growing from the edge `dir` names. */
const clipOf = (v: number, dir: Direction): string => {
  const r = `${Math.round((1 - Math.min(1, Math.max(0, v))) * 10000) / 100}%`;
  return dir === "left" ? `inset(0 ${r} 0 0)` : dir === "right" ? `inset(0 0 0 ${r})` : dir === "top" ? `inset(0 0 ${r} 0)` : `inset(${r} 0 0 0)`;
};

/** A prop's turn about its pivot, and the blur and the fill, as the step leaves them. The pivot is the transform origin, so a scale on the same prop turns about it too. */
function setLook(g: SVGGElement, mod: PropMods | undefined) {
  if (!mod) return;
  if (mod.rotate) {
    g.style.transformBox = "fill-box";
    g.style.transformOrigin = `${mod.rotate.px * 100}% ${mod.rotate.py * 100}%`;
    g.style.rotate = `${mod.rotate.deg}deg`;
  }
  if (mod.fill) g.style.clipPath = clipOf(mod.fill.value, mod.fill.dir);
  if (mod.blur) g.style.filter = `blur(${mod.blur}px)`;
}

/** The line a `strike` draws through a prop (across a text, corner to corner on anything else), inside the prop's own group so it moves and fades with it. */
function strikeLine(g: SVGGElement, b: DOMRect, prop: Prop, color: string): SVGLineElement {
  const line = document.createElementNS(NS, "line");
  const text = prop.kind === "text";
  const pad = text ? 6 : 0;
  line.setAttribute("x1", String(b.x - pad));
  line.setAttribute("x2", String(b.x + b.width + pad));
  line.setAttribute("y1", String(text ? b.y + b.height * 0.56 : b.y));
  line.setAttribute("y2", String(text ? b.y + b.height * 0.56 : b.y + b.height));
  line.setAttribute("stroke", color);
  line.setAttribute("stroke-width", String(Math.round(Math.min(10, Math.max(3, (text ? b.height : Math.min(b.width, b.height)) * 0.07)) * 10) / 10));
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("pathLength", "1");
  line.setAttribute("data-strike", "");
  g.append(line);
  return line;
}

/** What one drawn mark is made of, so an arriving effect can animate it. */
interface MarkParts { el: SVGElement; kind: "stroke" | "sweep" | "drop" }

/** The ring or box (`encircle`), check or cross (`stamp`) and marker or underline (`mark`) a prop has at this step, drawn inside its group from its box `b`. */
function markShapes(g: SVGGElement, b: DOMRect, prop: Prop, mod: PropMods): Map<"encircle" | "stamp" | "mark", MarkParts> {
  const out = new Map<"encircle" | "stamp" | "mark", MarkParts>();
  const mk = (tag: string, attrs: Record<string, string>) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
  const stroke = (el: SVGElement, color: string, w: number) => { el.setAttribute("fill", "none"); el.setAttribute("stroke", color); el.setAttribute("stroke-width", String(w)); el.setAttribute("stroke-linecap", "round"); el.setAttribute("stroke-linejoin", "round"); el.setAttribute("pathLength", "1"); };
  const w = Math.max(b.width, 8), h = Math.max(b.height, 8), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const sw = Math.round(Math.min(7, Math.max(3.5, Math.min(w, h) * 0.05)) * 10) / 10;
  if (mod.encircle) {
    const { form, color } = mod.encircle;
    const el = form === "box" ? mk("rect", { x: String(b.x - 14), y: String(b.y - 14), width: String(w + 28), height: String(h + 28), rx: "12" }) : mk("ellipse", { cx: String(cx), cy: String(cy), rx: String(w / 2 * 1.2 + 14), ry: String(h / 2 * 1.2 + 14) });
    stroke(el, color, sw); el.setAttribute("data-mark", "encircle"); g.append(el); out.set("encircle", { el, kind: "stroke" });
  }
  if (mod.mark) {
    const { form, color } = mod.mark;
    if (form === "underline") {
      const y = b.y + b.height + 4;
      const el = mk("line", { x1: String(b.x - 4), x2: String(b.x + b.width + 4), y1: String(y), y2: String(y) });
      stroke(el, color, Math.max(4, Math.min(9, b.height * 0.08))); el.setAttribute("data-mark", "mark"); g.append(el); out.set("mark", { el, kind: "stroke" });
    } else {
      const el = mk("rect", { x: String(b.x - 8), y: String(b.y + b.height * 0.12), width: String(b.width + 16), height: String(b.height * 0.8), rx: "6", fill: color });
      el.setAttribute("opacity", "0.6"); el.setAttribute("data-mark", "mark"); g.insertBefore(el, g.firstChild); out.set("mark", { el, kind: "sweep" });
    }
  }
  if (mod.stamp) {
    const { form, color } = mod.stamp;
    const s = Math.min(120, Math.max(44, Math.min(w, h) * 0.7));
    // the badge sits on the prop's top-right corner; for a text it goes past the last letter, level with the line, so it hides no word
    const text = prop.kind === "text";
    const x = b.x + b.width + (text ? s * 0.6 : 0), y = text ? b.y + b.height / 2 : b.y;
    const d = form === "cross" ? `M${-s * 0.28} ${-s * 0.28}L${s * 0.28} ${s * 0.28}M${s * 0.28} ${-s * 0.28}L${-s * 0.28} ${s * 0.28}` : `M${-s * 0.3} ${s * 0.02}L${-s * 0.08} ${s * 0.26}L${s * 0.32} ${-s * 0.26}`;
    const badge = mk("g", { transform: `translate(${x} ${y})`, "data-mark": "stamp" });
    const inner = mk("g", {});
    (inner as SVGElement & { style: CSSStyleDeclaration }).style.transformBox = "fill-box";
    (inner as SVGElement & { style: CSSStyleDeclaration }).style.transformOrigin = "center";
    const disc = mk("circle", { r: String(s / 2), fill: "#ffffff", stroke: color, "stroke-width": String(Math.max(3, s * 0.07)) });
    const glyph = mk("path", { d, fill: "none", stroke: color, "stroke-width": String(Math.max(5, s * 0.11)), "stroke-linecap": "round", "stroke-linejoin": "round" });
    inner.append(disc, glyph); badge.append(inner); g.append(badge); out.set("stamp", { el: inner, kind: "drop" });
  }
  return out;
}

/** Darkens everything outside `target` (a hole around its box in a veil over the whole diagram). */
function spotlightVeil(svg: SVGSVGElement, layer: SVGGElement, target: SVGGElement, strength: number): SVGPathElement {
  const b = target.getBBox();
  const pad = 16, vb = svg.viewBox.baseVal, m = 4000;
  const x = b.x - pad, y = b.y - pad, w = b.width + 2 * pad, h = b.height + 2 * pad, r = Math.min(24, w / 2, h / 2);
  const outer = `M${vb.x - m} ${vb.y - m}H${vb.x + vb.width + m}V${vb.y + vb.height + m}H${vb.x - m}Z`;
  const hole = `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
  const veil = document.createElementNS(NS, "path");
  veil.setAttribute("d", `${outer}${hole}`);
  veil.setAttribute("fill-rule", "evenodd");
  veil.setAttribute("fill", "#000000");
  veil.setAttribute("data-spotlight", "");
  veil.style.opacity = String(strength);
  layer.append(veil);
  return veil;
}

export function drawProps(svg: SVGSVGElement, fx: EffectView, animate: boolean): () => void {
  const layer = document.createElementNS(NS, "g");
  layer.setAttribute("data-dp-props", "");
  layer.setAttribute("pointer-events", "none");
  const nodes = new Map<string, SVGGElement>();
  for (const p of fx.props) {
    if (isPinned(p)) continue; // drawn by PinnedProps, in a corner of the window
    const mod = fx.mods?.get(p.id);
    const g = drawProp(modifiedProp(p, mod), fx.urls);
    g.style.opacity = fx.shown.has(p.id) ? String(ownOpacity(p) * (mod?.dim ? DIM_LEVEL : 1)) : String(fx.ghost ?? 0);
    if (mod?.scale !== undefined && mod.scale !== 1) setScale(g, mod.scale);
    nodes.set(p.id, g);
    layer.append(g);
  }
  svg.append(layer);
  // what needs the drawn size (a line through a prop, the spotlight's hole) is made once the layer is in the document
  const strikes = new Map<string, SVGLineElement>();
  const marks = new Map<string, Map<"encircle" | "stamp" | "mark", MarkParts>>();
  for (const p of fx.props) {
    const g = nodes.get(p.id), mod = fx.mods?.get(p.id);
    if (!g) continue;
    // the box is taken before anything is added to the group, so a mark never widens the next one
    const needsBox = mod?.strike || mod?.encircle || mod?.stamp || mod?.mark;
    const b = needsBox ? g.getBBox() : null;
    if (b && mod?.strike) strikes.set(p.id, strikeLine(g, b, p, mod.strike));
    if (b && mod) marks.set(p.id, markShapes(g, b, p, mod));
    setLook(g, mod);
  }
  const spot = fx.spotlight, was = fx.prevSpotlight;
  const spotG = spot && fx.shown.has(spot.target) ? nodes.get(spot.target) : undefined;
  const veil = spot && spotG ? spotlightVeil(svg, layer, spotG, spot.strength) : null;

  const animations: Animation[] = [];
  const frames: number[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  if (animate && fx.arriving) {
    for (const e of fx.arriving) {
      if (isElementTarget(e.target)) continue; // diagram elements fade with the reveal; see `withoutHidden`
      const g = nodes.get(e.target);
      const prop = fx.props.find((p) => p.id === e.target);
      if (!g || !prop) continue;
      const delay = fx.startAt?.get(e.id) ?? e.delay * 1000 + (e.timing === "after" ? fx.revealMs : 0);
      const duration = e.duration * 1000;
      // a move to nothing (`to: 0`) also fades the prop out on its way
      if (e.type === "move" && e.to === 0) animations.push(g.animate([{ opacity: ownOpacity(prop) }, { opacity: fx.ghost ?? 0 }], { duration, delay, easing: "ease", fill: "backwards" }));
      if (e.type === "move" && e.via?.length) {
        // along a curve: the prop is drawn where it ends up, and each frame offsets it by where the curve was, minus where it ends
        const N = 48, end = [e.dx ?? 0, e.dy ?? 0], pts = pathOffsets(e, N);
        const ease = e.ease === "linear" ? (u: number) => u : (u: number) => 1 - Math.pow(1 - u, 3);
        const frames2 = Array.from({ length: N + 1 }, (_, i) => { const p = pts[Math.round(ease(i / N) * N)]; return { transform: `translate(${p[0] - end[0]}px, ${p[1] - end[1]}px)` }; });
        animations.push(g.animate(frames2, { duration, delay, easing: "linear", fill: "backwards" }));
      } else if (e.type === "move") {
        // drawn where it ends up; the animation shows the way from where it was (an ease-out landing, no overshoot)
        animations.push(g.animate([{ transform: `translate(${-(e.dx ?? 0)}px, ${-(e.dy ?? 0)}px)` }, { transform: "translate(0px, 0px)" }], { duration, delay, easing: easingCss(e.ease, "cubic-bezier(.16,1,.3,1)"), fill: "backwards" }));
      } else if (e.type === "scale") {
        const from = fx.prevMods?.get(prop.id)?.scale ?? 1, to = fx.mods?.get(prop.id)?.scale ?? 1;
        setScale(g, to);
        animations.push(g.animate([{ scale: String(from) }, { scale: String(to) }], { duration, delay, easing: easingCss(e.ease, "cubic-bezier(.16,1,.3,1)"), fill: "backwards" }));
      } else if (e.type === "count" && prop.kind === "text" && e.from !== undefined && e.to !== undefined) {
        const t = g.querySelector("text") as SVGTextElement;
        const ax = Number(t.getAttribute("x") ?? prop.x);
        const set = (n: number) => setLines(t, [countText(e, n)], ax, prop.fontSize);
        set(e.from); // the starting number shows until the count begins
        const start = performance.now() + delay;
        const ease = e.ease === "linear" ? (u: number) => u : (u: number) => 1 - Math.pow(1 - u, 3);
        const step = (now: number) => {
          const u = Math.min(1, Math.max(0, (now - start) / duration));
          set(u >= 1 ? e.to! : e.from! + (e.to! - e.from!) * ease(u));
          if (u < 1) frames.push(requestAnimationFrame(step));
        };
        frames.push(requestAnimationFrame(step));
      } else if (e.type === "dim" || e.type === "undim") {
        const from = e.type === "dim" ? 1 : DIM_LEVEL, to = e.type === "dim" ? DIM_LEVEL : 1;
        if (fx.shown.has(prop.id)) animations.push(g.animate([{ opacity: ownOpacity(prop) * from }, { opacity: ownOpacity(prop) * to }], { duration, delay, easing: "ease", fill: "backwards" }));
      } else if ((e.type === "settext" || e.type === "recolor") && delay > 0) {
        // the old words or colour stay until the moment of the change, then swap at once (a readout is not a rolling counter)
        const old = drawProp(modifiedProp(prop, fx.prevMods?.get(prop.id)), fx.urls);
        old.style.opacity = g.style.opacity;
        g.style.visibility = "hidden";
        layer.insertBefore(old, g);
        timers.push(setTimeout(() => { old.remove(); g.style.visibility = ""; }, delay));
      } else if (e.type === "rotate") {
        const from = fx.prevMods?.get(prop.id)?.rotate?.deg ?? 0, to = fx.mods?.get(prop.id)?.rotate?.deg ?? 0;
        animations.push(g.animate([{ rotate: `${from}deg` }, { rotate: `${to}deg` }], { duration, delay, easing: easingCss(e.ease, "cubic-bezier(.16,1,.3,1)"), fill: "backwards" }));
      } else if (e.type === "fill") {
        const now = fx.mods?.get(prop.id)?.fill, before = fx.prevMods?.get(prop.id)?.fill;
        if (now) animations.push(g.animate([{ clipPath: clipOf(before?.value ?? e.from ?? 0, now.dir) }, { clipPath: clipOf(now.value, now.dir) }], { duration, delay, easing: easingCss(e.ease, "cubic-bezier(.16,1,.3,1)"), fill: "backwards" }));
      } else if (e.type === "blur") {
        const from = fx.prevMods?.get(prop.id)?.blur ?? 0, to = fx.mods?.get(prop.id)?.blur ?? 0;
        animations.push(g.animate([{ filter: `blur(${from}px)` }, { filter: `blur(${to}px)` }], { duration, delay, easing: "ease", fill: "backwards" }));
      } else if (e.type === "strike") {
        const line = strikes.get(prop.id);
        if (line) animations.push(line.animate([{ strokeDasharray: "1", strokeDashoffset: "1" }, { strokeDasharray: "1", strokeDashoffset: "0" }], { duration, delay, easing: "ease-out", fill: "backwards" }));
      } else if (e.type === "encircle" || e.type === "stamp" || e.type === "mark") {
        const part = marks.get(prop.id)?.get(e.type);
        if (part) {
          if (part.kind === "stroke") animations.push(part.el.animate([{ strokeDasharray: "1", strokeDashoffset: "1" }, { strokeDasharray: "1", strokeDashoffset: "0" }], { duration, delay, easing: "ease-out", fill: "backwards" }));
          else if (part.kind === "sweep") { (part.el as SVGElement & { style: CSSStyleDeclaration }).style.transformBox = "fill-box"; (part.el as SVGElement & { style: CSSStyleDeclaration }).style.transformOrigin = "left center"; animations.push(part.el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration, delay, easing: "ease-out", fill: "backwards" })); }
          else animations.push(part.el.animate([{ opacity: 0, transform: "scale(2.2)" }, { opacity: 1, transform: "scale(1)" }], { duration, delay, easing: "cubic-bezier(.2,1.2,.4,1)", fill: "backwards" }));
        }
      } else if (e.type === "slide") {
        const far = Math.abs(e.dx ?? DEFAULT_SLIDE), side = e.dir ?? "left";
        const off = side === "left" ? [-far, 0] : side === "right" ? [far, 0] : side === "top" ? [0, -far] : [0, far];
        animations.push(g.animate([{ opacity: 0, transform: `translate(${off[0]}px, ${off[1]}px)` }, { opacity: ownOpacity(prop), transform: "translate(0px, 0px)" }], { duration, delay, easing: easingCss(e.ease, "cubic-bezier(.16,1,.3,1)"), fill: "backwards" }));
      } else if (e.type === "spotlight") {
        // fades the veil in (or, when it is switched off, out: the veil of the step before is drawn again for the way down)
        if (veil && spot) animations.push(veil.animate([{ opacity: was && was.target === spot.target ? was.strength : 0 }, { opacity: spot.strength }], { duration, delay, easing: "ease", fill: "backwards" }));
        else if (was && !spot) {
          const old = nodes.get(was.target);
          if (old) {
            const ghost = spotlightVeil(svg, layer, old, was.strength);
            const a = ghost.animate([{ opacity: was.strength }, { opacity: 0 }], { duration, delay, easing: "ease", fill: "both" });
            a.onfinish = () => ghost.remove();
            animations.push(a);
          }
        }
      } else if (e.type === "pulse") {
        const b = g.getBBox();
        const ring = document.createElementNS(NS, "ellipse");
        const r = Math.max(14, Math.max(b.width, b.height) / 2 + 6);
        for (const [k, v] of [["cx", b.x + b.width / 2], ["cy", b.y + b.height / 2], ["rx", r], ["ry", r]] as const) ring.setAttribute(k, String(v));
        ring.setAttribute("fill", "none");
        ring.setAttribute("stroke", e.color ?? "#FFB547");
        ring.setAttribute("stroke-width", "3");
        ring.style.opacity = "0";
        ring.style.transformBox = "fill-box";
        ring.style.transformOrigin = "center";
        layer.append(ring);
        animations.push(ring.animate([{ opacity: 0.9, transform: "scale(0.7)" }, { opacity: 0, transform: "scale(1.9)" }], { duration, delay, easing: "ease-out", fill: "backwards" }));
      } else if (e.type === "type" && prop.kind === "text") {
        const lines = textLines(prop);
        const total = lines.reduce((n, l) => n + l.length + 1, 0);
        const t = g.querySelector("text") as SVGTextElement;
        const ax = Number(t.getAttribute("x") ?? prop.x);
        setLines(t, [""], ax, prop.fontSize);
        const start = performance.now() + delay;
        const step = (now: number) => {
          const p = Math.min(1, Math.max(0, (now - start) / duration));
          let left = Math.round(total * p);
          // the typed part of each line, so the line breaks stay where the finished text has them
          setLines(t, lines.map((l) => { const part = l.slice(0, Math.max(0, left)); left -= l.length + 1; return part; }), ax, prop.fontSize);
          if (p < 1) frames.push(requestAnimationFrame(step));
        };
        frames.push(requestAnimationFrame(step));
      } else if (e.type === "draw" && prop.kind === "drawing") {
        penDraw(g, prop, { delay, duration, showPen: e.showPen !== false }, animations, frames);
      } else if (e.type === "pop") {
        animations.push(g.animate([{ opacity: 0, transform: "scale(0.4)" }, { opacity: ownOpacity(prop), transform: "scale(1)" }], { duration, delay, easing: "cubic-bezier(.2,1.4,.4,1)", fill: "backwards" }));
      } else if (e.type === "show") {
        animations.push(g.animate([{ opacity: 0 }, { opacity: ownOpacity(prop) }], { duration, delay, easing: "ease", fill: "backwards" }));
      } else if (e.type === "hide") {
        // the end state is already hidden; show it fading out from where it was
        animations.push(g.animate([{ opacity: ownOpacity(prop) }, { opacity: fx.ghost ?? 0 }], { duration, delay, easing: "ease", fill: "backwards" }));
      }
    }
  }
  if (animate && fx.travel) {
    // packets that keep running along a line, at a steady pace, while the step (and the ones after it) are on screen
    let n = 0;
    for (const [id, color] of fx.travel) {
      const prop = fx.props.find((p) => p.id === id);
      if (!prop || prop.kind !== "drawing" || !fx.shown.has(id)) continue;
      const s = prop.strokes[0];
      const pts = s.points.map(([a, b]) => [prop.x + (a * prop.w) / prop.vw, prop.y + (b * prop.h) / prop.vh] as [number, number]);
      const d = prop.smooth ? curveD(pts) : pathD(pts);
      for (const [r, op] of [[13, 0.22], [6, 1]] as const) {
        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("r", String(r));
        dot.setAttribute("fill", color ?? "#FFB547");
        dot.style.opacity = String(op);
        dot.style.offsetPath = `path("${d}")`;
        dot.style.offsetRotate = "0deg";
        layer.append(dot);
        animations.push(dot.animate([{ offsetDistance: "0%" }, { offsetDistance: "100%" }], { duration: 2400, delay: n * 500, iterations: Infinity, easing: "linear" }));
      }
      n += 1;
    }
  }
  return () => {
    animations.forEach((a) => a.cancel());
    frames.forEach((f) => cancelAnimationFrame(f));
    timers.forEach((t) => clearTimeout(t));
    layer.remove();
  };
}
