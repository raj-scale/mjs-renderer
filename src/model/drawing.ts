import { z } from "zod";

export type Point = readonly [number, number];

/** Strokes are stored in the diagram's own coordinates (the SVG viewBox), so they move and scale with it. */
export interface Stroke {
  id: string;
  color: string;
  /** Pen width in diagram units. */
  width: number;
  points: Point[];
}

export type Tool = "hand" | "pen" | "eraser";

export interface PenSettings {
  tool: Tool;
  color: string;
  /** Pen width in points (CSS pixels at 100% zoom). */
  width: number;
}

export const MIN_WIDTH = 1;
export const MAX_WIDTH = 40;
export const PEN_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b", "#7c3aed", "#111827"];
export const DEFAULT_PEN: PenSettings = { tool: "hand", color: PEN_COLORS[0], width: 4 };

const COLOR = /^#[0-9a-fA-F]{6}$/;
export const isValidColor = (c: unknown): c is string => typeof c === "string" && COLOR.test(c);
export const clampWidth = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Number.isFinite(w) ? Math.round(w) : DEFAULT_PEN.width));

/** Anything arriving from another window is checked before it is used. */
export function sanitizePen(p: unknown): PenSettings {
  const o = (typeof p === "object" && p !== null ? p : {}) as Partial<PenSettings>;
  return {
    tool: o.tool === "pen" || o.tool === "eraser" || o.tool === "hand" ? o.tool : DEFAULT_PEN.tool,
    color: isValidColor(o.color) ? o.color : DEFAULT_PEN.color,
    width: clampWidth(Number(o.width)),
  };
}

// ---- geometry ----

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** True if the eraser circle (centre, radius) touches the stroke's line, counting half the pen width. */
export function strokeTouches(stroke: Stroke, centre: Point, radius: number): boolean {
  const reach = radius + stroke.width / 2;
  const pts = stroke.points;
  if (pts.length === 1) return dist(centre, pts[0]) <= reach;
  for (let i = 1; i < pts.length; i++) if (distanceToSegment(centre, pts[i - 1], pts[i]) <= reach) return true;
  return false;
}

/** Removes every stroke the eraser touches. Returns the same array when nothing was touched. */
export function eraseAt(strokes: Stroke[], centre: Point, radius: number): Stroke[] {
  const kept = strokes.filter((s) => !strokeTouches(s, centre, radius));
  return kept.length === strokes.length ? strokes : kept;
}

/** Appends a point unless it is closer than `minGap` to the previous one, which keeps strokes small. */
export function addPoint(points: Point[], p: Point, minGap: number): Point[] {
  const last = points[points.length - 1];
  return last && dist(last, p) < minGap ? points : [...points, p];
}

const r = (n: number) => Math.round(n * 100) / 100;

/** An SVG path for a stroke: a dot for one point, otherwise a curve through the midpoints for a smooth line. */
export function pathD(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const [x0, y0] = points[0];
  if (points.length === 1) return `M${r(x0)} ${r(y0)}h0.01`; // a zero-length line draws nothing; a tiny one draws a round dot
  if (points.length === 2) return `M${r(x0)} ${r(y0)}L${r(points[1][0])} ${r(points[1][1])}`;
  let d = `M${r(x0)} ${r(y0)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [cx, cy] = points[i], [nx, ny] = points[i + 1];
    d += `Q${r(cx)} ${r(cy)} ${r((cx + nx) / 2)} ${r((cy + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  return d + `L${r(last[0])} ${r(last[1])}`;
}

/**
 * An SVG path that passes through every point with a smooth curve (Catmull-Rom turned into cubic Beziers); two points are a straight line.
 * Unlike `pathD`, which rounds off a pen stroke by curving between midpoints, the curve here touches each point, so a curved connector
 * can be placed exactly.
 */
export function curveD(points: readonly Point[]): string {
  if (points.length < 3) return pathD(points);
  let d = `M${r(points[0][0])} ${r(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${r(c1x)} ${r(c1y)} ${r(c2x)} ${r(c2y)} ${r(p2[0])} ${r(p2[1])}`;
  }
  return d;
}

// ---- storage ----

const StrokeSchema = z.object({
  id: z.string().max(40),
  color: z.string().regex(COLOR),
  width: z.number().positive().max(10_000),
  points: z.array(z.tuple([z.number().finite(), z.number().finite()])).min(1).max(20_000),
});
const MAX_STROKES = 5000;

/** Parses saved drawings. Anything malformed is dropped, never trusted. */
export function parseStrokes(json: string | null): Stroke[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    return raw
      .slice(0, MAX_STROKES)
      .flatMap((s) => {
        const r = StrokeSchema.safeParse(s);
        return r.success ? [r.data as Stroke] : [];
      });
  } catch {
    return [];
  }
}
