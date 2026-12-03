import type { DrawingProp, Stroke } from "./effects";
import { MAX_DRAWING_POINTS, MAX_STROKES } from "./effects";

type Pt = readonly [number, number];

/** A stroke as it is drawn on the canvas: diagram units, any number of points. */
export interface RawStroke {
  color: string;
  width: number;
  points: readonly Pt[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function perpendicular(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
}

/** Ramer-Douglas-Peucker: keeps the points that matter for the shape of the line within `tolerance`. */
export function simplify(points: readonly Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let worst = 0, at = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = perpendicular(points[i], points[lo], points[hi]);
      if (d > worst) (worst = d, (at = i));
    }
    if (at >= 0 && worst > tolerance) {
      keep[at] = true;
      stack.push([lo, at], [at, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Turns the strokes the author drew (diagram units) into a drawing prop: the box is the strokes' bounds, padded by half the thickest
 * pen, the points move into the box's own space, are simplified (more if the drawing is too big) and rounded. Null for no strokes.
 */
export function makeDrawing(id: string, raw: readonly RawStroke[], alt = ""): DrawingProp | null {
  const strokes = raw.filter((s) => s.points.length > 0).slice(0, MAX_STROKES);
  if (strokes.length === 0) return null;
  const pad = Math.max(...strokes.map((s) => s.width)) / 2 + 1;
  const xs = strokes.flatMap((s) => s.points.map((p) => p[0])), ys = strokes.flatMap((s) => s.points.map((p) => p[1]));
  const left = Math.min(...xs) - pad, top = Math.min(...ys) - pad;
  const w = Math.max(1, Math.max(...xs) + pad - left), h = Math.max(1, Math.max(...ys) + pad - top);
  let out: Stroke[] = [];
  for (let tol = Math.max(...strokes.map((s) => s.width)) / 4; ; tol *= 1.6) {
    out = strokes.map((s) => ({ color: s.color, width: r1(Math.max(0.5, Math.min(80, s.width))), points: simplify(s.points, tol).map(([x, y]) => [r1(x - left), r1(y - top)] as [number, number]) }));
    if (out.reduce((n, s) => n + s.points.length, 0) <= MAX_DRAWING_POINTS || tol > 1e4) break;
  }
  return { id, kind: "drawing", x: r1(left), y: r1(top), w: r1(w), h: r1(h), vw: r1(w), vh: r1(h), strokes: out, alt };
}

/** How long a pen takes to draw this drawing: about as long as the line is long, between one and eight seconds. */
export const penSeconds = (d: DrawingProp): number =>
  Math.min(8, Math.max(1, Math.round((d.strokes.reduce((n, s) => n + strokeLength(s), 0) * (d.w / d.vw)) / 15) / 10));

/** The length of a stroke's polyline (local units); strokes are drawn in time in proportion to it. */
export const strokeLength = (s: Stroke) => s.points.reduce((n, p, i) => (i === 0 ? 0 : n + Math.hypot(p[0] - s.points[i - 1][0], p[1] - s.points[i - 1][1])), 0);
