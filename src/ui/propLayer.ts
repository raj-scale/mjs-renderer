import type { Effect, Prop } from "../model/effects";
import { isElementTarget, isPinned } from "../model/effects";
import { pathD } from "../model/drawing";
import { strokeLength } from "../model/drawingProp";

const NS = "http://www.w3.org/2000/svg";
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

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
  /** In the editor a prop that is not on screen at the previewed step is drawn faint (this opacity) so it can still be placed. Absent: not drawn. */
  ghost?: number;
}

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fills a text element with `text`, one tspan per line. Text is set as text content only, never as markup. */
function setLines(el: SVGTextElement, text: string, x: number, size: number) {
  el.replaceChildren();
  text.split("\n").forEach((line, i) => {
    const t = document.createElementNS(NS, "tspan");
    t.setAttribute("x", String(x));
    t.setAttribute("dy", i === 0 ? "0" : String(size * 1.25));
    t.textContent = line === "" ? "​" : line;
    el.append(t);
  });
}

function draw(prop: Prop, urls: Readonly<Record<string, string>>): SVGGElement {
  const g = document.createElementNS(NS, "g") as SVGGElement;
  g.setAttribute("data-prop-id", prop.id);
  g.style.transformBox = "fill-box";
  g.style.transformOrigin = "center";
  if (prop.kind === "text") {
    const t = document.createElementNS(NS, "text") as SVGTextElement;
    t.setAttribute("x", String(prop.x));
    t.setAttribute("y", String(prop.y));
    t.setAttribute("font-size", String(prop.fontSize));
    t.setAttribute("font-family", FONT);
    t.setAttribute("font-weight", prop.bold ? "700" : "400");
    t.setAttribute("fill", prop.color);
    t.setAttribute("dominant-baseline", "hanging");
    t.style.whiteSpace = "pre";
    setLines(t, prop.text, prop.x, prop.fontSize);
    g.append(t);
  } else if (prop.kind === "drawing") {
    // the strokes are in the drawing's own space; a transform scales them into the box (a plain group, not a nested <svg>, so
    // nothing that looks for "the diagram's svg" ever finds a second one)
    const box = document.createElementNS(NS, "g");
    box.setAttribute("transform", `translate(${prop.x} ${prop.y}) scale(${prop.w / prop.vw} ${prop.h / prop.vh})`);
    for (const s of prop.strokes) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", pathD(s.points));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", s.color);
      path.setAttribute("stroke-width", String(s.width));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("pathLength", "1");
      box.append(path);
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
export function drawProps(svg: SVGSVGElement, fx: EffectView, animate: boolean): () => void {
  const layer = document.createElementNS(NS, "g");
  layer.setAttribute("data-dp-props", "");
  layer.setAttribute("pointer-events", "none");
  const nodes = new Map<string, SVGGElement>();
  for (const p of fx.props) {
    if (isPinned(p)) continue; // drawn by PinnedProps, in a corner of the window
    const g = draw(p, fx.urls);
    g.style.opacity = fx.shown.has(p.id) ? "1" : String(fx.ghost ?? 0);
    nodes.set(p.id, g);
    layer.append(g);
  }
  svg.append(layer);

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
      if (e.type === "type" && prop.kind === "text") {
        const text = prop.text;
        const t = g.querySelector("text") as SVGTextElement;
        setLines(t, "", prop.x, prop.fontSize);
        const start = performance.now() + delay;
        const step = (now: number) => {
          const p = Math.min(1, Math.max(0, (now - start) / duration));
          setLines(t, text.slice(0, Math.round(text.length * p)), prop.x, prop.fontSize);
          if (p < 1) frames.push(requestAnimationFrame(step));
        };
        frames.push(requestAnimationFrame(step));
      } else if (e.type === "draw" && prop.kind === "drawing") {
        penDraw(g, prop, { delay, duration, showPen: e.showPen !== false }, animations, frames);
      } else if (e.type === "pop") {
        animations.push(g.animate([{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "scale(1)" }], { duration, delay, easing: "cubic-bezier(.2,1.4,.4,1)", fill: "backwards" }));
      } else if (e.type === "show") {
        animations.push(g.animate([{ opacity: 0 }, { opacity: 1 }], { duration, delay, easing: "ease", fill: "backwards" }));
      } else if (e.type === "hide") {
        // the end state is already hidden; show it fading out from where it was
        animations.push(g.animate([{ opacity: 1 }, { opacity: fx.ghost ?? 0 }], { duration, delay, easing: "ease", fill: "backwards" }));
      }
    }
  }
  return () => {
    animations.forEach((a) => a.cancel());
    frames.forEach((f) => cancelAnimationFrame(f));
    timers.forEach((t) => clearTimeout(t));
    layer.remove();
  };
}
