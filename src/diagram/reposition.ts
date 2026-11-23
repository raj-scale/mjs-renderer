import type { DiagramIndex } from "./elements";

/** How far a node has been moved from where the layout put it, in diagram (viewBox) units. */
export interface Offset { dx: number; dy: number }
export type Offsets = Readonly<Record<string, Offset>>;
interface Rect { cx: number; cy: number; hw: number; hh: number }

/** The point where the line from the centre of `r` toward (tx, ty) leaves the rectangle. E5-S13 */
export function clipToRect(r: Rect, tx: number, ty: number): { x: number; y: number } {
  const dx = tx - r.cx, dy = ty - r.cy;
  if (dx === 0 && dy === 0) return { x: r.cx, y: r.cy };
  const s = Math.min(dx !== 0 ? r.hw / Math.abs(dx) : Infinity, dy !== 0 ? r.hh / Math.abs(dy) : Infinity);
  return { x: r.cx + dx * Math.min(s, 1), y: r.cy + dy * Math.min(s, 1) };
}

/** A straight arrow path between two boxes, from edge to edge along the line through their centres. */
export function routeBetween(a: Rect, b: Rect): { d: string; mid: { x: number; y: number } } {
  const p = clipToRect(a, b.cx, b.cy), q = clipToRect(b, a.cx, a.cy);
  return { d: `M${p.x},${p.y}L${q.x},${q.y}`, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
}

const BASE = "dpBase"; // dataset key: the transform / path the layout produced
const num = (v: string | null) => (v ? parseFloat(v) : 0);

function nodeCentre(g: SVGElement): { x: number; y: number } {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(g.dataset[BASE] ?? g.getAttribute("transform") ?? "");
  return { x: m ? parseFloat(m[1]) : 0, y: m ? parseFloat(m[2]) : 0 };
}

/** The element's box in diagram units, moved by `o`. Nodes are centred on their translate; clusters carry absolute coordinates. */
function rectOf(el: SVGElement, kind: string, o: Offset | undefined): Rect | null {
  if (kind === "node") {
    const c = nodeCentre(el);
    const box = (el as unknown as SVGGraphicsElement).getBBox?.();
    if (!box) return null;
    return { cx: c.x + (o?.dx ?? 0) + box.x + box.width / 2, cy: c.y + (o?.dy ?? 0) + box.y + box.height / 2, hw: box.width / 2, hh: box.height / 2 };
  }
  const r = el.querySelector("rect");
  if (!r) return null;
  const x = num(r.getAttribute("x")), y = num(r.getAttribute("y")), w = num(r.getAttribute("width")), h = num(r.getAttribute("height"));
  return { cx: x + w / 2, cy: y + h / 2, hw: w / 2, hh: h / 2 };
}

/**
 * Applies node offsets to a rendered diagram: moves the nodes, re-routes every arrow that touches a moved node
 * (restoring the others to the layout's own path) and carries arrow labels along. Safe to call repeatedly with any
 * offsets; an empty set puts everything back. E5-S13
 */
export function applyOffsets(index: DiagramIndex, offsets: Offsets): void {
  for (const [key, { kind, els }] of index.elements) {
    if (kind !== "node") continue;
    const g = els[0];
    if (g.dataset[BASE] === undefined) g.dataset[BASE] = g.getAttribute("transform") ?? "";
    const o = offsets[key];
    const c = nodeCentre(g);
    if (o && (o.dx || o.dy)) g.setAttribute("transform", `translate(${c.x + o.dx}, ${c.y + o.dy})`);
    else g.setAttribute("transform", g.dataset[BASE]!);
  }
  for (const [key, { kind, els }] of index.elements) {
    if (kind !== "edge") continue;
    const path = els.find((e) => e.tagName.toLowerCase() === "path");
    const label = els.find((e) => e !== path);
    if (!path) continue;
    if (path.dataset[BASE] === undefined) {
      path.dataset[BASE] = path.getAttribute("d") ?? "";
      path.dataset.dpBaseDash = path.style.strokeDasharray;
    }
    if (label && label.dataset[BASE] === undefined) label.dataset[BASE] = label.getAttribute("transform") ?? "";
    const ends = index.structure.edges.get(key);
    const a = ends && index.elements.get(ends.from), b = ends && index.elements.get(ends.to);
    const moved = !!ends && (!!offsets[ends.from] || !!offsets[ends.to]);
    let mid: { x: number; y: number } | null = null;
    if (moved && a && b) {
      if (ends.from === ends.to) {
        // a loop travels with its node
        const o = offsets[ends.from];
        path.setAttribute("transform", `translate(${o.dx}, ${o.dy})`);
        path.setAttribute("d", path.dataset[BASE]!);
        path.style.strokeDasharray = path.dataset.dpBaseDash ?? "";
        if (label) shiftLabel(label, o.dx, o.dy);
        continue;
      }
      const ra = rectOf(a.els[0], a.kind, offsets[ends.from]), rb = rectOf(b.els[0], b.kind, offsets[ends.to]);
      if (ra && rb) {
        const r = routeBetween(ra, rb);
        path.removeAttribute("transform");
        path.setAttribute("d", r.d);
        // The layout gives each arrow a dash pattern cut to its own length ("0 0 32 4": a long dash, then a gap for the
        // arrowhead). On a path of another length that repeats as visible dashes, so such a pattern is dropped.
        if (/^\s*0[ ,]+0[ ,]/.test(path.dataset.dpBaseDash ?? "")) path.style.strokeDasharray = "none";
        mid = r.mid;
      }
    }
    if (!mid) {
      path.removeAttribute("transform");
      path.setAttribute("d", path.dataset[BASE]!);
      path.style.strokeDasharray = path.dataset.dpBaseDash ?? "";
      if (label) label.setAttribute("transform", label.dataset[BASE]!);
      continue;
    }
    if (label) {
      // the label keeps its offset from the arrow's middle: move it by how far the middle moved
      const orig = originalMid(path);
      shiftLabel(label, mid.x - orig.x, mid.y - orig.y);
    }
  }
}

function shiftLabel(label: SVGElement, dx: number, dy: number) {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(label.dataset[BASE] ?? "");
  const x = m ? parseFloat(m[1]) : 0, y = m ? parseFloat(m[2]) : 0;
  label.setAttribute("transform", `translate(${x + dx}, ${y + dy})`);
}

/** The middle of the arrow as the layout drew it. */
function originalMid(path: SVGElement): { x: number; y: number } {
  const p = path as unknown as SVGGeometryElement;
  const d = p.getAttribute("d");
  p.setAttribute("d", p.dataset[BASE]!);
  const len = p.getTotalLength?.() ?? 0;
  const pt = p.getPointAtLength?.(len / 2) ?? { x: 0, y: 0 };
  if (d !== null) p.setAttribute("d", d);
  return { x: pt.x, y: pt.y };
}
