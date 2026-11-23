export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export type Point = readonly [number, number];

/** Everything a label must stay clear of, in the diagram's own units. */
export interface Obstacles {
  /** Boxes: nodes, edge labels, subgraph titles and borders. */
  rects: Rect[];
  /** Points sampled along the lines of edges. */
  points: Point[];
  /** The area a label should stay inside when it can (an SVG's viewBox). Absent for Mermaid, whose diagrams have their own padding. */
  bounds?: Rect;
}

/** Labels are larger than the diagram's own text (16 units). */
export const LABEL_FONT_PX = 24;
export const LABEL_PAD = 4;
/** Space kept clear around the label, and half the thickness given to a line. */
const MARGIN = 6;
const LINE = 4;
const GAP = 10;
const STEP = 8;
const MAX_DISTANCE = 520;
const CELL = 32;

// ---- text ----

export interface LineBox {
  /** The text on its one line, with runs of spaces collapsed. */
  text: string;
  w: number;
  h: number;
}

/** The size of a label that is a single line of text, with a little padding. */
export function lineBox(text: string, measure: (s: string) => number, fontPx = LABEL_FONT_PX, pad = LABEL_PAD): LineBox {
  const one = text.replace(/\s+/g, " ").trim();
  return { text: one, w: Math.ceil(measure(one)) + 2 * pad, h: Math.round(fontPx * 1.2) + 2 * pad };
}

// ---- geometry ----

export const union = (rects: readonly Rect[]): Rect | null =>
  rects.length === 0
    ? null
    : rects.reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }));

const grow = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });
const meets = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const inside = (r: Rect, p: Point) => p[0] >= r.left && p[0] <= r.right && p[1] >= r.top && p[1] <= r.bottom;

/** Points bucketed into a grid, so a rectangle only checks the few points near it. */
class PointGrid {
  private cells = new Map<string, Point[]>();
  constructor(points: readonly Point[]) {
    for (const p of points) {
      const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
      (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(p);
    }
  }
  anyIn(r: Rect): boolean {
    for (let cx = Math.floor(r.left / CELL); cx <= Math.floor(r.right / CELL); cx++)
      for (let cy = Math.floor(r.top / CELL); cy <= Math.floor(r.bottom / CELL); cy++) {
        const pts = this.cells.get(`${cx},${cy}`);
        if (pts?.some((p) => inside(r, p))) return true;
      }
    return false;
  }
}

const within = (r: Rect, b: Rect) => r.left >= b.left && r.top >= b.top && r.right <= b.right && r.bottom <= b.bottom;

/**
 * Shapes that enclose other shapes (a dashed region, a layer band) are containers: their inside is free space and
 * only their border is an obstacle. `rects` are the boxes of single shapes with the id of the unit each belongs to;
 * a box that fully encloses the boxes of at least two other units becomes four thin strips, the others stay whole.
 */
export function containerBorders(boxes: readonly { rect: Rect; owner: string }[], thickness: number): Rect[] {
  const out: Rect[] = [];
  const tol = 1;
  for (const { rect: r, owner } of boxes) {
    const inner = new Set(boxes.filter((o) => o.owner !== owner && o.rect.left >= r.left - tol && o.rect.top >= r.top - tol && o.rect.right <= r.right + tol && o.rect.bottom <= r.bottom + tol).map((o) => o.owner));
    if (inner.size < 2) {
      out.push(r);
      continue;
    }
    const t = thickness / 2;
    out.push(
      { left: r.left - t, top: r.top - t, right: r.right + t, bottom: r.top + t },
      { left: r.left - t, top: r.bottom - t, right: r.right + t, bottom: r.bottom + t },
      { left: r.left - t, top: r.top, right: r.left + t, bottom: r.bottom },
      { left: r.right - t, top: r.top, right: r.right + t, bottom: r.bottom },
    );
  }
  return out;
}

/** True if `r`, with a small margin around it, touches any box or line of the diagram. */
function covers(r: Rect, obstacles: Obstacles, grid = new PointGrid(obstacles.points)): boolean {
  const probe = grow(r, MARGIN);
  if (obstacles.rects.some((o) => meets(probe, o))) return true;
  return grid.anyIn(grow(probe, LINE));
}

/** Whether a label occupying `r` covers (or crowds) part of the diagram. */
export const overlapsObstacles = (r: Rect, obstacles: Obstacles): boolean => covers(r, obstacles);

/** Where a hand-placed label goes: its centre is the group's centre plus the offset. Returns its top-left corner. */
export function offsetPlacement(anchor: Rect, size: { w: number; h: number }, offset: { dx: number; dy: number }): { x: number; y: number } {
  const cx = (anchor.left + anchor.right) / 2 + offset.dx, cy = (anchor.top + anchor.bottom) / 2 + offset.dy;
  return { x: cx - size.w / 2, y: cy - size.h / 2 };
}

/** The offset that puts a label whose top-left is at (x, y) where it is, relative to the group's centre. */
export function offsetFor(anchor: Rect, size: { w: number; h: number }, at: { x: number; y: number }): { dx: number; dy: number } {
  return { dx: at.x + size.w / 2 - (anchor.left + anchor.right) / 2, dy: at.y + size.h / 2 - (anchor.top + anchor.bottom) / 2 };
}

/** The side a label was put on, for tests and styling. */
export type Side = "right" | "below" | "left" | "above" | "corner" | "outside";

export interface Placement {
  x: number;
  y: number;
  side: Side;
  /** How far the label is from the group's box. */
  distance: number;
}

/**
 * Finds the nearest place for a label of size `w` by `h` next to `anchor` (the group's box) where it touches no
 * obstacle. It tries the right, below, left, and above, with a few alignments each, at growing distances, then the
 * corners. If nothing nearby is free it goes just outside everything, so it never covers any element.
 */
export function placeLabel(anchor: Rect, size: { w: number; h: number }, obstacles: Obstacles): Placement {
  const grid = new PointGrid(obstacles.points);
  const { w, h } = size;
  const cx = (anchor.left + anchor.right) / 2, cy = (anchor.top + anchor.bottom) / 2;

  const bounds = obstacles.bounds;
  const free = (r: Rect) => !covers(r, obstacles, grid) && (!bounds || within(r, bounds));

  for (let d = GAP; d <= MAX_DISTANCE; d += STEP) {
    const candidates: [Side, number, number][] = [
      ["right", anchor.right + d, cy - h / 2],
      ["right", anchor.right + d, anchor.top],
      ["right", anchor.right + d, anchor.bottom - h],
      ["below", cx - w / 2, anchor.bottom + d],
      ["below", anchor.left, anchor.bottom + d],
      ["below", anchor.right - w, anchor.bottom + d],
      ["left", anchor.left - d - w, cy - h / 2],
      ["left", anchor.left - d - w, anchor.top],
      ["left", anchor.left - d - w, anchor.bottom - h],
      ["above", cx - w / 2, anchor.top - d - h],
      ["above", anchor.left, anchor.top - d - h],
      ["above", anchor.right - w, anchor.top - d - h],
      ["corner", anchor.right + d, anchor.bottom + d],
      ["corner", anchor.left - d - w, anchor.bottom + d],
      ["corner", anchor.right + d, anchor.top - d - h],
      ["corner", anchor.left - d - w, anchor.top - d - h],
    ];
    for (const [side, x, y] of candidates) {
      if (free({ left: x, top: y, right: x + w, bottom: y + h })) return { x, y, side, distance: d };
    }
  }

  // Nothing free nearby: go just outside the whole diagram, level with the group.
  const everything = union([anchor, ...obstacles.rects, ...obstacles.points.map((p): Rect => ({ left: p[0], top: p[1], right: p[0], bottom: p[1] }))])!;
  return { x: everything.right + GAP + MARGIN + LINE, y: cy - h / 2, side: "outside", distance: everything.right - anchor.right };
}
