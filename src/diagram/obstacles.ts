import type { Obstacles, Point, Rect } from "../model/labelPlacement";
import { containerBorders, union } from "../model/labelPlacement";
import type { ElementKey } from "../model/presentation";
import type { DiagramIndex } from "./elements";

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Reads the viewBox of a rendered diagram's SVG element, in the diagram's own units. */
export function viewBoxOfSvg(svg: SVGSVGElement): ViewBox {
  const v = svg.viewBox.baseVal;
  return { x: v.x, y: v.y, w: v.width, h: v.height };
}

/** Spacing between samples taken along an edge, in diagram units. */
const SAMPLE_EVERY = 6;
/** Thickness given to a subgraph's border, in diagram units. */
const BORDER = 8;

/** Maps screen coordinates to the diagram's own units (the SVG's viewBox). */
function converter(svg: SVGSVGElement) {
  const vb = viewBoxOfSvg(svg);
  const r = svg.getBoundingClientRect();
  const scale = r.width / vb.w;
  const ok = scale > 0 && Number.isFinite(scale);
  const toRect = (c: DOMRect): Rect => ({
    left: vb.x + (c.left - r.left) / scale,
    top: vb.y + (c.top - r.top) / scale,
    right: vb.x + (c.right - r.left) / scale,
    bottom: vb.y + (c.bottom - r.top) / scale,
  });
  const toPoint = (x: number, y: number): Point => [vb.x + (x - r.left) / scale, vb.y + (y - r.top) / scale];
  return { ok, toRect, toPoint };
}

const visible = (c: DOMRect) => c.width > 0 || c.height > 0;

/**
 * Everything on the diagram a label must stay clear of: every node, edge, edge label, and subgraph border and
 * title, revealed or not (an element that appears later must not turn out to be under the label). The interior
 * of a subgraph is free, since it is only background. Measured from the rendered SVG.
 */
export function collectObstacles(svg: SVGSVGElement, index: DiagramIndex): Obstacles | null {
  const c = converter(svg);
  if (!c.ok) return null;
  const rects: Rect[] = [];
  const points: Point[] = [];
  const nodeBoxes: { rect: Rect; owner: string }[] = [];

  for (const { els, kind, key } of index.elements.values()) {
    if (kind === "node") {
      for (const el of els) {
        const b = el.getBoundingClientRect();
        if (visible(b)) nodeBoxes.push({ rect: c.toRect(b), owner: key });
      }
    } else if (kind === "subgraph") {
      for (const el of els) {
        const box = el.querySelector(":scope > rect")?.getBoundingClientRect();
        if (box && visible(box)) {
          const r = c.toRect(box);
          rects.push(
            { left: r.left - BORDER / 2, top: r.top - BORDER / 2, right: r.right + BORDER / 2, bottom: r.top + BORDER / 2 },
            { left: r.left - BORDER / 2, top: r.bottom - BORDER / 2, right: r.right + BORDER / 2, bottom: r.bottom + BORDER / 2 },
            { left: r.left - BORDER / 2, top: r.top, right: r.left + BORDER / 2, bottom: r.bottom },
            { left: r.right - BORDER / 2, top: r.top, right: r.right + BORDER / 2, bottom: r.bottom },
          );
        }
        const title = el.querySelector(".cluster-label")?.getBoundingClientRect();
        if (title && visible(title)) rects.push(c.toRect(title));
      }
    } else {
      for (const el of els) {
        if (el.tagName.toLowerCase() === "path") {
          const path = el as unknown as SVGPathElement;
          const m = path.getScreenCTM();
          const len = path.getTotalLength();
          if (!m) continue;
          for (let at = 0; at <= len + 0.1; at += SAMPLE_EVERY) {
            const p = path.getPointAtLength(Math.min(at, len));
            points.push(c.toPoint(m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f));
          }
        } else {
          const b = el.getBoundingClientRect(); // the edge's text label
          if (visible(b)) rects.push(c.toRect(b));
        }
      }
    }
  }
  // A shape enclosing other elements is a container: only its border is in the way, not its inside.
  rects.push(...containerBorders(nodeBoxes, BORDER));
  return { rects, points, ...(index.bounds ? { bounds: index.bounds } : {}) };
}

/** The box a label should sit beside: the group's nodes and subgraphs if it has any, otherwise all of its elements. */
export function groupAnchor(svg: SVGSVGElement, index: DiagramIndex, keys: readonly ElementKey[]): Rect | null {
  const c = converter(svg);
  if (!c.ok) return null;
  const nodes: Rect[] = [];
  const all: Rect[] = [];
  for (const key of keys) {
    const entry = index.elements.get(key);
    if (!entry) continue;
    for (const el of entry.els) {
      const b = el.getBoundingClientRect();
      if (!visible(b)) continue;
      const r = c.toRect(b);
      all.push(r);
      if (entry.kind !== "edge") nodes.push(r);
    }
  }
  return union(nodes) ?? union(all);
}
