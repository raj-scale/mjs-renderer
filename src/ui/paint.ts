import type { ElementKind } from "../diagram/elements";

const SHAPES = "rect, polygon, circle, ellipse, path, line, polyline";
const LINES = new Set(["path", "line", "polyline"]);
const UNGROUPED = "#f59e0b";
/** The outline of an element that is selected in the editor. It wins over the group color and the ungrouped marker. */
export const SELECTED = "#2563eb";

/** Mixes a #rrggbb color with white. `amount` is how much of the color to keep (0 to 1). */
export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c * amount + 255 * (1 - amount));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, "0")).join("")}`;
}

export interface PaintState {
  color?: string;
  active: boolean;
  ungrouped: boolean;
  /** Selected in the editor: a solid blue outline over whatever else is drawn. */
  selected?: boolean;
}

/** The declarations that show a group's color, the active group's tint, or the ungrouped marker. */
export function declarations(kind: ElementKind, s: PaintState, opts: { noFill?: boolean } = {}): string {
  const d: string[] = [];
  if (s.ungrouped) {
    d.push(`stroke:${UNGROUPED}`, "stroke-dasharray:5 4");
    if (kind !== "edge") d.push("stroke-width:3px");
  } else if (s.color) {
    d.push(`stroke:${s.color}`, "stroke-width:3px");
  }
  if (s.color && !s.ungrouped) {
    if (kind === "edge" && s.active) d.push("stroke-width:4.5px");
    // An open outline (an SVG unit's stroke-only path) must stay unfilled, or the tint would flood it.
    if (kind === "node" && s.active && !opts.noFill) d.push(`fill:${tint(s.color, 0.22)}`);
    if (kind === "subgraph") d.push(`fill:${tint(s.color, s.active ? 0.16 : 0.08)}`);
  }
  // last, so it wins over the declarations above (all are !important)
  if (s.selected) d.push(`stroke:${SELECTED}`, `stroke-width:${kind === "edge" ? "4px" : "3.5px"}`, "stroke-dasharray:none");
  return d.map((x) => `${x} !important`).join(";");
}

/** The shapes of an element that carry its fill and stroke. Edge labels and arrowheads are left alone. */
function shapesOf(els: SVGElement[], kind: ElementKind): SVGElement[] {
  if (kind === "edge") return els.filter((e) => LINES.has(e.tagName.toLowerCase()));
  if (kind === "subgraph") return els.flatMap((e) => [...e.querySelectorAll<SVGElement>(":scope > rect")]);
  // An element may be a group holding shapes (Mermaid nodes) or itself a shape (an SVG unit's leaves).
  return els.flatMap((e) => [...(e.matches(SHAPES) ? [e] : []), ...e.querySelectorAll<SVGElement>(SHAPES)]);
}

/**
 * Paints an element's shapes with inline `!important` declarations placed after whatever the diagram
 * itself set. Mermaid writes `classDef`, `style`, and `linkStyle` as inline `!important` too, so a
 * stylesheet rule could never win over a diagram that colors its own boxes; a later declaration in the
 * same inline style does. The original style is remembered and restored when the state is cleared.
 */
export function paintElement(els: SVGElement[], kind: ElementKind, state: PaintState) {
  for (const shape of shapesOf(els, kind)) {
    const fill = shape.getAttribute("fill");
    const decl = declarations(kind, state, { noFill: fill === "none" || fill === "transparent" });
    if (shape.dataset.dpOrigStyle === undefined) shape.dataset.dpOrigStyle = shape.getAttribute("style") ?? "";
    const orig = shape.dataset.dpOrigStyle;
    const next = decl ? `${orig}${orig && !orig.trimEnd().endsWith(";") ? ";" : ""}${decl}` : orig;
    if (next) shape.setAttribute("style", next);
    else shape.removeAttribute("style");
  }
}
