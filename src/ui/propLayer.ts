import type { Effect, Prop } from "../model/effects";
import { isElementTarget } from "../model/effects";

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
      const delay = e.delay * 1000 + (e.timing === "after" ? fx.revealMs : 0);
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
