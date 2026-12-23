// Phase 64: the page `dp preview` and `dp lint` drive. It draws one step of a slide on a 1600x900 stage with the app's own code (the
// diagram's elements through `applyVisibility`, the props through `drawProps`, pinned props in their window corner), with no animation,
// and measures what is on screen so `src/model/lint.ts` can look for overlaps. Not part of the app's build.
import { renderDiagram } from "../diagram/render";
import { applyVisibility } from "../diagram/apply";
import { visibleKeys } from "../model/reveal";
import { effectState, isPinned, withReveals, withoutHidden, type Prop } from "../model/effects";
import type { Meta } from "../model/presentation";
import type { Rect, Unit } from "../model/lint";
import { drawProps, fontOf, type EffectView } from "../ui/propLayer";
import { extendViewBox } from "../diagram/extent";

const NS = "http://www.w3.org/2000/svg";
const STAGE = { w: 1600, h: 900 };

export interface PreviewJob {
  source: string;
  kind: "mermaid" | "svg";
  meta: Meta;
  /** Image prop asset name to a data URL. */
  images: Record<string, string>;
  step: number;
}
export interface PreviewResult { units: Unit[]; steps: number; names: string[]; canvas: { w: number; h: number } }

const rectOf = (r: DOMRect, o: DOMRect): Rect => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
function union(rs: Rect[]): Rect | null {
  if (rs.length === 0) return null;
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}
const hasBox = (r: Rect) => r.w > 0.5 && r.h > 0.5;

/** Points along an SVG path in stage pixels, about 4 apart. */
function samplesOf(p: SVGGeometryElement, origin: DOMRect): [number, number][] {
  const len = p.getTotalLength();
  const m = p.getScreenCTM();
  if (!m || !(len > 0)) return [];
  const out: [number, number][] = [];
  for (let d = 0; d <= len; d += 4) {
    const pt = p.getPointAtLength(d).matrixTransform(m);
    out.push([pt.x - origin.left, pt.y - origin.top]);
  }
  return out;
}

function measureElement(id: string, el: SVGGraphicsElement, origin: DOMRect): Unit[] {
  const tag = el.tagName.toLowerCase();
  const rect = rectOf(el.getBoundingClientRect(), origin);
  const solid = "rect, circle, ellipse, image, foreignObject";
  const hasText = tag === "text" || !!el.querySelector("text, foreignObject");
  const hasSolid = ["rect", "circle", "ellipse", "image"].includes(tag) || !!el.querySelector(solid);
  const strokes = tag === "path" || tag === "line" || tag === "polyline" ? [el as unknown as SVGGeometryElement] : [...el.querySelectorAll<SVGGeometryElement>("path, line, polyline")];
  if (!hasText && !hasSolid && strokes.length > 0) {
    // an arrow: its box is useless (it spans the cards it joins), so it is measured along its path
    return [{ id, kind: "line", rect, samples: strokes.flatMap((s) => samplesOf(s, origin)) }];
  }
  if (!hasBox(rect)) return [];
  // the element itself counts too: a card is often several sibling parts under one key
  const within = (sel: string) => [...(el.matches(sel) ? [el] : []), ...el.querySelectorAll(sel)];
  const textBoxes = within("text, foreignObject").map((t) => rectOf(t.getBoundingClientRect(), origin)).filter(hasBox);
  const shapeEls = within("rect, circle, ellipse, polygon").map((t) => ({ tag: t.tagName.toLowerCase(), r: rectOf(t.getBoundingClientRect(), origin) })).filter((x) => hasBox(x.r));
  const biggest = shapeEls.reduce<{ tag: string; r: Rect } | null>((m, x) => (!m || x.r.w * x.r.h > m.r.w * m.r.h ? x : m), null);
  return [{ id, kind: "box", rect, shapes: union(shapeEls.map((x) => x.r)), texts: union(textBoxes), curved: !!biggest && biggest.tag !== "rect" }];
}

async function render(job: PreviewJob): Promise<PreviewResult> {
  const stage = document.getElementById("stage")!;
  stage.replaceChildren();
  const meta = withReveals(job.meta);
  const rendered = await renderDiagram(job.source, "written", job.kind);
  const holder = document.createElement("div");
  holder.innerHTML = extendViewBox(rendered.svg, meta.props); // the app grows the canvas to hold every prop
  const svg = holder.querySelector("svg") as SVGSVGElement;
  const vb = svg.viewBox.baseVal;
  svg.removeAttribute("style");
  svg.setAttribute("width", String(STAGE.w));
  svg.setAttribute("height", String(STAGE.h));
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  stage.append(svg);

  const index = rendered.buildIndex(svg);
  rendered.styled?.(svg, index, "pv");
  const step = Math.max(0, Math.min(job.step, meta.groups.length));
  const state = effectState(meta, step);
  const visible = withoutHidden(visibleKeys(meta, step), state.hidden)!;
  applyVisibility(index, visible, "instant");
  const urls = job.images;
  const view: EffectView = { props: meta.props ?? [], urls, shown: state.shown, mods: state.mods, travel: state.travel, spotlight: state.spotlight, prevSpotlight: null, arriving: null, token: 0, revealMs: 0 };
  if (view.props.length > 0) drawProps(svg, view, false);

  // pinned props sit in a corner of the window and are sized by its width, as `PinnedProps` does for the presentation window
  const unit = STAGE.w / 100;
  const pinnedEls: { prop: Prop; el: HTMLElement }[] = [];
  for (const p of view.props.filter(isPinned)) {
    if (p.kind !== "text" && p.kind !== "image") continue;
    const { corner, inset, size, dx = 0, dy = 0 } = p.pin!;
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;${corner[0] === "t" ? "top" : "bottom"}:${(inset + dy) * unit}px;${corner[1] === "l" ? "left" : "right"}:${(inset + dx) * unit}px;`;
    if (p.kind === "image") {
      const w = size * unit;
      el.style.width = `${w}px`; el.style.height = `${w * (p.h / p.w)}px`;
      const img = document.createElement("img");
      img.src = urls[p.asset] ?? ""; img.style.cssText = "width:100%;height:100%;object-fit:contain;display:block";
      el.append(img);
    } else {
      el.style.cssText += `font-size:${size * unit}px;font-weight:${p.bold ? 700 : 400};color:${p.color};white-space:pre;line-height:1.25;font-family:${fontOf(p)};text-align:${corner[1] === "r" ? "right" : "left"}`;
      el.textContent = p.text;
    }
    stage.append(el);
    pinnedEls.push({ prop: p, el });
  }
  await document.fonts?.ready;
  await Promise.all([...stage.querySelectorAll("img")].map((i) => i.decode().catch(() => undefined)));

  const origin = stage.getBoundingClientRect();
  const units: Unit[] = [];
  for (const [key, { els }] of index.elements) {
    if (!visible.has(key)) continue;
    // the parts of one element (a card's frame, icon and text; an arrow and its label) become one box and one line
    const parts = els.flatMap((el) => measureElement(key, el as SVGGraphicsElement, origin));
    const boxes = parts.filter((u) => u.kind === "box");
    const frame = union(boxes.map((u) => u.rect));
    // a stroke drawn inside the element's own box is detail (an icon's outline), not an arrow
    const within = (r: Rect) => !!frame && r.x >= frame.x - 1 && r.y >= frame.y - 1 && r.x + r.w <= frame.x + frame.w + 1 && r.y + r.h <= frame.y + frame.h + 1;
    const lines = parts.filter((u) => u.kind === "line" && !within(u.rect));
    if (boxes.length) units.push({ id: key, kind: "box", rect: union(boxes.map((u) => u.rect))!, shapes: union(boxes.flatMap((u) => (u.shapes ? [u.shapes] : []))), texts: union(boxes.flatMap((u) => (u.texts ? [u.texts] : []))), curved: boxes.some((u) => u.curved) });
    if (lines.length) units.push({ id: key, kind: "line", rect: union(lines.map((u) => u.rect))!, samples: lines.flatMap((u) => [...(u.samples ?? [])]) });
  }
  for (const g of svg.querySelectorAll<SVGGElement>("[data-dp-props] > [data-prop-id]")) {
    if (parseFloat(g.style.opacity || "1") < 0.05) continue;
    let r = rectOf(g.getBoundingClientRect(), origin);
    if (!hasBox(r)) continue;
    const prop = view.props.find((p) => p.id === g.getAttribute("data-prop-id"));
    if (prop?.kind === "drawing") continue; // a stroke is drawn across things on purpose
    // a text's box includes the room above and below the letters, so two stacked lines would seem to touch
    if (prop?.kind === "text") r = { x: r.x, y: r.y + r.h * 0.18, w: r.w, h: r.h * 0.64 };
    units.push({ id: `prop:${g.getAttribute("data-prop-id")}`, kind: "box", rect: r, text: prop?.kind === "text" });
  }
  for (const { prop, el } of pinnedEls) units.push({ id: `pinned:${prop.id}`, kind: "pinned", rect: rectOf(el.getBoundingClientRect(), origin) });
  void vb; void NS;
  return { units, steps: meta.groups.length, names: meta.groups.map((g) => g.name), canvas: STAGE };
}

(window as unknown as { dpPreview: { render: typeof render } }).dpPreview = { render };
