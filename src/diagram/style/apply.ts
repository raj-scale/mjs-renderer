// Restyles a rendered Mermaid flowchart with a theme (Phase 50.4). Mermaid keeps the layout; this only changes how
// things are painted, so every element keeps its `data-dp-key` and the reveal, highlight and pen code is unaffected.
// Everything is inline `!important` because Mermaid's own CSS, classDef and linkStyle are.
import type { DiagramIndex } from "../elements";
import type { Classification, EdgeClass, NodeClass, Tone } from "../../model/style/classify";
import { resolveComponent, resolveType, type Theme } from "../../model/style/theme";

export interface StyleOptions {
  /** Makes the ids this adds (markers, patterns) unique when several copies of one diagram are on a page. */
  uid: string;
}

type Props = Record<string, unknown>;
const num = (v: unknown, d: number): number => (typeof v === "number" ? v : d);
const str = (v: unknown, d: string): string => (typeof v === "string" ? v : d);

/** `#RRGGBB` and alpha to `rgba(...)`. Anything else (a name, a gradient) is returned as it is. */
export function rgba(color: string, alpha = 1): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${+alpha.toFixed(3)})`;
}

const SVGNS = "http://www.w3.org/2000/svg";
const el = (tag: string, attrs: Record<string, string | number> = {}): SVGElement => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e as SVGElement;
};

// Text spacing is left overridable (WCAG 1.4.12): a reader's own spacing must be able to win, so it is not `!important`.
const OVERRIDABLE = new Set(["letter-spacing", "line-height", "word-spacing"]);
const important = (e: Element, decl: Record<string, string>) => {
  const s = (e as HTMLElement).style;
  for (const [k, v] of Object.entries(decl)) s.setProperty(k, v, OVERRIDABLE.has(k) ? "" : "important");
};

const toneColor = (theme: Theme, tone: Tone): string => str((theme.tones as Record<string, Props>)[tone]?.color, theme.tokens.color.ink);
const toneEdgeAlpha = (theme: Theme, tone: Tone): number => num((theme.tones as Record<string, Props>)[tone]?.edgeAlpha, 1);

/**
 * Font declarations for a type token. Mermaid measured every label at the `node` size, so a label is never drawn larger
 * than that (a bigger one would overflow its box); smaller is fine.
 */
const typeCss = (theme: Theme, name: string, scale = 1): Record<string, string> => {
  const t = resolveType(theme, name, scale);
  const size = Math.min(t.size, resolveType(theme, "node", scale).size);
  return {
    "font-family": t.family,
    "font-weight": String(t.weight),
    "font-size": `${size}px`,
    "letter-spacing": `${+((t.trackingPx * size) / t.size).toFixed(2)}px`,
  };
};

/** The component for a node: the role picks it, the shape is the fallback, and a variant or tone variant refines it. */
export function nodeComponent(theme: Theme, n: NodeClass): { name: string; props: Props } {
  const mapping = theme.mapping as { roles?: Record<string, { component: string; variant?: string }>; shapes?: Record<string, string> };
  const byRole = mapping.roles?.[n.role];
  const name = byRole?.component ?? mapping.shapes?.[n.shape] ?? "card";
  let props: Props = resolveComponent(theme, name);
  const variants = (props.variants ?? {}) as Record<string, Props>;
  if (byRole?.variant && variants[byRole.variant]) props = { ...props, ...variants[byRole.variant] };
  const toneVariants = (props.toneVariants ?? {}) as Record<string, Props>;
  if (toneVariants[n.tone]) props = { ...props, ...toneVariants[n.tone] };
  return { name, props };
}

const SHAPE_TAGS = new Set(["rect", "polygon", "path", "circle", "ellipse"]);

/**
 * Restyled text can be wider than Mermaid's measurement (a monospace reject reason in a box sized for sans text).
 * A plain box grows to fit it and the label stays centred. Needs real layout: with no layout (jsdom) it does nothing.
 * `unitsPerPx` is how many diagram units one screen pixel covers.
 */
function fitLabel(g: SVGElement, box: SVGElement, padX: number, unitsPerPx: number) {
  const label = g.querySelector<SVGElement>(":scope > g.label");
  const fo = label?.querySelector("foreignObject");
  const p = fo?.querySelector("p");
  if (!label || !fo || !p || !unitsPerPx) return;
  const range = document.createRange();
  range.selectNodeContents(p);
  const text = range.getBoundingClientRect().width * unitsPerPx;
  const w = Number(box.getAttribute("width"));
  const h = Number(fo.getAttribute("height"));
  if (!text || !w || text + 2 * padX <= w) return;
  const need = text + 2 * padX;
  const x = Number(box.getAttribute("x"));
  box.setAttribute("x", String(x - (need - w) / 2));
  box.setAttribute("width", String(need));
  // the label sits at the middle of the node, which has not moved
  const m = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(label.getAttribute("transform") ?? "");
  const ty = m ? Number(m[2]) : -h / 2;
  const textW = Math.ceil(text) + 4;
  fo.setAttribute("width", String(textW));
  label.setAttribute("transform", `translate(${-textW / 2}, ${ty})`);
  important(fo.querySelector("div") as HTMLElement, { width: "100%", "max-width": "none", "white-space": "nowrap" });
}

/** A component's `shadow` ({dy, blur, color, alpha}) as a CSS drop-shadow, or none. */
function shadowCss(v: unknown): string {
  const s = v as Props | undefined;
  if (!s || typeof s !== "object") return "none";
  return `drop-shadow(0px ${num(s.dy, 4)}px ${num(s.blur, 12)}px ${rgba(str(s.color, "#000000"), num(s.alpha, 0.15))})`;
}

/** The colour a style with `colorBy: "group"` gives an element: the colour of its group, if it has one. */
function groupPaint(theme: Theme, key: string): string | undefined {
  const t = theme as unknown as { colorBy?: string; groupColors?: Record<string, string> };
  return t.colorBy === "group" ? t.groupColors?.[key] : undefined;
}

function styleNode(g: SVGElement, n: NodeClass, theme: Theme, unitsPerPx: number, paint?: string) {
  const base = nodeComponent(theme, n).props;
  const props = paint ? { ...base, fill: paint, fillAlpha: 0.22, stroke: paint, strokeAlpha: 0.95 } : base;
  const shapes = Array.from(g.children).filter((c) => SHAPE_TAGS.has(c.tagName.toLowerCase()));
  let boxToFit: SVGElement | undefined;
  const fill = str(props.fill, "none");
  const stroke = str(props.stroke, "none");
  for (const s of shapes) {
    important(s, {
      fill: fill === "none" ? "none" : rgba(fill, num(props.fillAlpha, 1)),
      stroke: rgba(stroke, num(props.strokeAlpha, 1)),
      "stroke-width": `${num(props.strokeWidth, 0)}px`,
      filter: shadowCss(props.shadow),
    });
    // Corner radius only on plain boxes. A diamond, cylinder or hexagon keeps Mermaid's own geometry (decision of 2026-12-17).
    const keep = ((theme.mapping as { keepShapes?: string[] }).keepShapes ?? []).includes(n.shape);
    if (s.tagName.toLowerCase() === "rect" && !keep) {
      const h = Number(s.getAttribute("height")) || 0;
      const r = props.shape === "pill" ? h / 2 : num(props.radius, 0);
      s.setAttribute("rx", String(Math.min(r, h / 2)));
      s.setAttribute("ry", String(Math.min(r, h / 2)));
    }
    if (s.tagName.toLowerCase() === "rect" && !keep && s === shapes[0]) boxToFit = s as SVGElement;
  }
  const label = g.querySelector<SVGElement>(":scope > g.label");
  if (label) {
    const labelType = str(props.label, "node");
    const color = rgba(str(props.labelColor, theme.tokens.color.ink));
    // the label's text is HTML inside a foreignObject
    label.querySelector("foreignObject")?.setAttribute("style", "overflow: visible");
    important(label, { color, fill: color, ...typeCss(theme, labelType) });
    label.querySelectorAll<HTMLElement>("span, p, div").forEach((t) => important(t, { color, ...typeCss(theme, labelType) }));
    // a diagram that sets htmlLabels: false draws its labels as SVG text, which Mermaid colours on the element itself
    label.querySelectorAll<SVGElement>("text, tspan").forEach((t) => important(t, { fill: color, "font-weight": String(resolveType(theme, labelType).weight >= 700 ? 600 : resolveType(theme, labelType).weight) }));
    if (boxToFit) fitLabel(g, boxToFit, num(props.padX, num(props.padding, 24)), unitsPerPx);
  }
}

function styleCluster(g: SVGElement, theme: Theme, paint?: string) {
  const zone = paint ? { ...resolveComponent(theme, "zone"), fill: paint, fillAlpha: 0.09, stroke: paint, strokeAlpha: 0.7 } : resolveComponent(theme, "zone");
  g.querySelectorAll(":scope > rect, :scope > path").forEach((r) => {
    important(r, {
      fill: rgba(str(zone.fill, "#fff"), num(zone.fillAlpha, 0.03)),
      stroke: rgba(str(zone.stroke, "#fff"), num(zone.strokeAlpha, 0.1)),
      "stroke-width": `${num(zone.strokeWidth, 3)}px`,
      filter: "none",
    });
    if (r.tagName.toLowerCase() === "rect") {
      r.setAttribute("rx", String(num(zone.radius, 0)));
      r.setAttribute("ry", String(num(zone.radius, 0)));
    }
  });
  const title = g.querySelector<SVGElement>(":scope > g.cluster-label");
  if (title) {
    const color = str(zone.titleColor, theme.tokens.color.ink);
    title.querySelector("foreignObject")?.setAttribute("style", "overflow: visible");
    important(title, { color, fill: color, ...typeCss(theme, str(zone.title, "zoneTitle")) });
    title.querySelectorAll<HTMLElement>("span, p, div").forEach((t) => important(t, { color, background: "transparent", ...typeCss(theme, str(zone.title, "zoneTitle")) }));
    title.querySelectorAll<SVGElement>("text, tspan").forEach((t) => important(t, { fill: color }));
  }
}

/** An arrowhead in a group's colour, added to the SVG's defs the first time it is needed. */
function paintMarker(path: SVGElement, theme: Theme, uid: string, paint: string): string {
  const id = `dp${uid}-ahg-${paint.replace(/\W/g, "")}`;
  const svg = path.ownerSVGElement;
  if (svg && !svg.querySelector(`[id="${id}"]`)) {
    const size = num((resolveComponent(theme, "edge").arrow as Props | undefined)?.size, 4);
    const m = el("marker", { id, viewBox: "0 0 10 10", refX: 7, refY: 5, markerWidth: size, markerHeight: size, orient: "auto" });
    m.appendChild(el("path", { d: "M0 0 L10 5 L0 10 Z", fill: paint }));
    (svg.querySelector(":scope > defs") ?? svg).appendChild(m);
  }
  return id;
}

const markerId = (uid: string, tone: Tone) => `dp${uid}-ah-${tone}`;

function dashFor(e: EdgeClass, width: number, theme: Theme): string {
  if (e.back) {
    const d = ((resolveComponent(theme, "edge").feedbackDash as number[] | undefined) ?? [14, 16]).join(" ");
    return d;
  }
  if (e.style === "dotted") return `0.1 ${width * 3}`;
  return "none";
}

function styleEdge(path: SVGElement, label: SVGElement | undefined, e: EdgeClass, theme: Theme, uid: string, paint?: string) {
  const comp = resolveComponent(theme, "edge");
  const width = num(comp.width, 4) * (e.style === "thick" ? 1.5 : 1);
  const color = paint ?? toneColor(theme, e.tone);
  important(path, {
    stroke: color,
    "stroke-opacity": String(toneEdgeAlpha(theme, e.tone)),
    "stroke-width": `${width}px`,
    "stroke-linecap": str(comp.cap, "round"),
    "stroke-linejoin": str(comp.join, "round"),
    "stroke-dasharray": dashFor(e, width, theme),
    "stroke-dashoffset": "0",
    fill: "none",
  });
  const marker = paint ? paintMarker(path, theme, uid, paint) : markerId(uid, e.tone);
  if (path.getAttribute("marker-end")) path.setAttribute("marker-end", `url(#${marker})`);
  if (path.getAttribute("marker-start")) path.setAttribute("marker-start", `url(#${marker})`);
  if (label) styleEdgeLabel(label, e, theme);
}

function styleEdgeLabel(g: SVGElement, e: EdgeClass, theme: Theme) {
  const chip = resolveComponent(theme, "chip");
  const color = toneColor(theme, e.tone);
  g.querySelectorAll<SVGElement>("text, tspan").forEach((t) => important(t, { fill: toneColor(theme, e.tone) }));
  const fo = g.querySelector("foreignObject");
  fo?.setAttribute("style", "overflow: visible");
  const box = g.querySelector<HTMLElement>("foreignObject > div");
  const span = g.querySelector<HTMLElement>("foreignObject span");
  if (!box || !span) return;
  // the label box was measured with Mermaid's text; center whatever we draw inside it
  important(box, { display: "flex", "align-items": "center", "justify-content": "center", width: "100%", height: "100%", background: "transparent" });
  important(span, { background: "transparent" });
  g.querySelectorAll<HTMLElement>("p").forEach((p) => important(p, { background: "transparent", margin: "0" }));
  if (e.chip !== undefined) {
    const h = num(chip.h, 40);
    const type = str(chip.label, "chip");
    important(span, {
      display: "inline-flex",
      "align-items": "center",
      "justify-content": "center",
      "min-width": `${num(chip.w, 76)}px`,
      height: `${h}px`,
      padding: "0 16px",
      "box-sizing": "border-box",
      "border-radius": `${num(chip.radius, h / 2)}px`,
      background: str(chip.fill, theme.tokens.color.bg),
      border: `${num(chip.strokeWidth, 2)}px solid ${rgba(color, num(chip.strokeAlpha, 0.8))}`,
      color,
      "white-space": "nowrap",
      "line-height": "1",
      ...typeCss(theme, type),
    });
    g.querySelectorAll<HTMLElement>("p").forEach((p) => important(p, { color, "font-size": `${resolveType(theme, type).size}px`, ...typeCss(theme, type) }));
  } else {
    const soft = theme.tokens.color.soft;
    important(span, { background: rgba(theme.tokens.color.bg, 0.9), padding: "2px 10px", "border-radius": "8px", color: soft, ...typeCss(theme, "sub") });
    g.querySelectorAll<HTMLElement>("p").forEach((p) => important(p, { color: soft, ...typeCss(theme, "sub") }));
  }
}

function addDefs(svg: SVGElement, theme: Theme, uid: string) {
  let defs = svg.querySelector<SVGElement>(":scope > defs");
  if (!defs) {
    defs = el("defs");
    svg.insertBefore(defs, svg.firstChild);
  }
  const comp = resolveComponent(theme, "edge");
  const size = num((comp.arrow as Props | undefined)?.size, 4);
  for (const tone of ["go", "reject", "neutral", "keep", "eval"] as Tone[]) {
    const m = el("marker", { id: markerId(uid, tone), viewBox: "0 0 10 10", refX: 7, refY: 5, markerWidth: size, markerHeight: size, orient: "auto" });
    m.appendChild(el("path", { d: "M0 0 L10 5 L0 10 Z", fill: toneColor(theme, tone) }));
    defs.appendChild(m);
  }
  return defs;
}

/** The background: a solid fill, then the theme's layers (dots, glows), sized to the diagram's own viewBox. */
function addBackground(svg: SVGElement, defs: SVGElement, theme: Theme, uid: string) {
  const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) return;
  const [x, y, w, h] = vb;
  const profile = Object.values(theme.profiles)[0] as { width: number; height: number };
  const sx = w / profile.width;
  const sy = h / profile.height;
  const bg = (theme.frame.background ?? {}) as { fill?: string; layers?: Props[] };
  const g = el("g", { class: "dp-bg", "pointer-events": "none" });
  g.appendChild(el("rect", { x, y, width: w, height: h, fill: str(bg.fill, theme.tokens.color.bg) }));
  (bg.layers ?? []).forEach((layer, i) => {
    const alpha = num(layer.alpha, 1);
    if (layer.type === "dots") {
      const sp = num(layer.spacing, 56);
      const id = `dp${uid}-dots${i}`;
      const pat = el("pattern", { id, width: sp, height: sp, patternUnits: "userSpaceOnUse", x: x + sp / 2, y: y + sp / 2 });
      pat.appendChild(el("circle", { cx: sp / 2, cy: sp / 2, r: num(layer.radius, 1.2), fill: str(layer.color, "#fff"), "fill-opacity": alpha }));
      defs.appendChild(pat);
      g.appendChild(el("rect", { x, y, width: w, height: h, fill: `url(#${id})` }));
    } else if (layer.type === "glow") {
      const id = `dp${uid}-glow${i}`;
      const c = str(layer.color, "#fff");
      const grad = el("radialGradient", { id, gradientUnits: "userSpaceOnUse", cx: x + num(layer.cx, 0) * sx, cy: y + num(layer.cy, 0) * sy, r: num(layer.r, 500) * sx });
      grad.appendChild(el("stop", { offset: 0, "stop-color": c, "stop-opacity": alpha }));
      grad.appendChild(el("stop", { offset: 0.62, "stop-color": c, "stop-opacity": 0 }));
      defs.appendChild(grad);
      g.appendChild(el("rect", { x, y, width: w, height: h, fill: `url(#${id})` }));
    }
  });
  const first = Array.from(svg.children).find((c) => !["style", "defs"].includes(c.tagName.toLowerCase()));
  svg.insertBefore(g, first ?? null);
}

/**
 * Paints a rendered diagram with `theme`. Call it once per inlined copy, after `buildIndex`.
 * It never moves or hides anything, and it does not touch opacity, so reveal still works.
 */
export function applyDiagramStyle(svg: SVGElement, index: DiagramIndex, cls: Classification, theme: Theme, opts: StyleOptions): void {
  svg.classList.add("dp-styled");
  const defs = addDefs(svg, theme, opts.uid);
  addBackground(svg, defs, theme, opts.uid);
  const vbW = Number((svg.getAttribute("viewBox") ?? "").split(/[\s,]+/)[2]);
  const px = svg.getBoundingClientRect().width;
  const unitsPerPx = px > 0 && vbW > 0 ? vbW / px : 0;
  for (const [key, { els, kind }] of index.elements) {
    if (kind === "node") {
      const n = cls.nodes.get(key);
      if (n) els.forEach((g) => styleNode(g, n, theme, unitsPerPx, groupPaint(theme, key)));
    } else if (kind === "subgraph") {
      els.forEach((g) => styleCluster(g, theme, groupPaint(theme, key)));
    } else {
      const e = cls.edges.get(key);
      if (!e) continue;
      const path = els.find((x) => x.tagName.toLowerCase() === "path");
      const label = els.find((x) => x.classList.contains("edgeLabel"));
      if (path) styleEdge(path, label, e, theme, opts.uid, groupPaint(theme, key));
    }
  }
}

/**
 * The Mermaid `%%{init}%%` directive that makes Mermaid measure text in the theme's font, so boxes fit the restyled text.
 * Prepend it to the source before rendering.
 */
export function styleInitDirective(theme: Theme): string {
  const node = resolveType(theme, "node");
  const m = ((theme.layout as Props).mermaid ?? {}) as Props;
  const spacing = ((theme.layout as Props).spacing ?? {}) as Props;
  const init = {
    // Mermaid turns every ' in a directive into ", which breaks the JSON, so the family goes in without quotes
    themeVariables: { fontFamily: node.family.replace(/['"]/g, ""), fontSize: `${node.size}px` },
    flowchart: {
      curve: str(m.curve, "linear"),
      wrappingWidth: num(m.wrappingWidth, 520),
      padding: num(m.padding, 28),
      nodeSpacing: num(spacing.node, 60),
      rankSpacing: num(spacing.layer, 80),
    },
  };
  return `%%{init: ${JSON.stringify(init)}}%%\n`;
}
