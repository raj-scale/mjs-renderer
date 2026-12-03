import type { DrawingProp, HandFontName, Stroke } from "./effects";
import { DEFAULT_PEN_SPEED, MAX_DRAWING_POINTS, MAX_HAND_TEXT, MAX_STROKES } from "./effects";
import { HAND_BASELINE, HAND_CAP, HAND_FONTS, HAND_SPACE } from "./handFont";
import { simplify } from "./drawingProp";

/**
 * Handwritten text (Phase 36): turns typed text into pen strokes, so it is drawn by the pen at presentation time like any drawing.
 * The letter shapes are single-stroke fonts (`handFont.ts`), so the pen follows the middle of each letter. A small steady wobble in
 * each letter's height and slant, the same every time for the same text, keeps it from looking typeset.
 */
export interface HandSpec {
  text: string;
  /** The height of a capital letter, in diagram units. */
  size: number;
  font: HandFontName;
}

export const DEFAULT_HAND: HandSpec = { text: "Handwritten text", size: 28, font: "cursive" };
const LETTER_GAP = 1; // font units of air between letters
const LINE_UNITS = 34; // a line is this many font units tall (capitals and the tails of g, y)

type Pt = [number, number];
const r1 = (n: number) => Math.round(n * 10) / 10;

/** A repeatable pseudo-random number in [-0.5, 0.5) for a letter's place in the text. */
function jitter(i: number, salt: number): number {
  let h = (i + 1) * 374761393 + salt * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5;
}

/** One pass of corner cutting: rounds the corners of a polyline and keeps its ends. */
function smooth(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export interface HandLayout {
  strokes: Stroke[];
  w: number;
  h: number;
}

/** The strokes for a text, in a space that starts at 0,0 with a margin of half the pen's width. Null when nothing can be drawn (no letters). */
export function layoutHandwriting(spec: HandSpec, color: string): HandLayout | null {
  const text = spec.text.slice(0, MAX_HAND_TEXT);
  const font = HAND_FONTS[spec.font];
  const k = spec.size / HAND_CAP;
  const width = Math.max(1, r1(spec.size * 0.09));
  const raw: Pt[][] = [];
  let line = 0, x = 0, n = 0;
  for (const ch of text) {
    n++;
    if (ch === "\n") { line++; x = 0; continue; }
    const g = font[ch];
    if (!g) { x += HAND_SPACE; continue; }
    const slant = jitter(n, 1) * 0.07, lift = jitter(n, 2) * 1.6;
    const [sin, cos] = [Math.sin(slant), Math.cos(slant)];
    for (const s of g.s.split(";")) {
      const pts = s.split(" ").map((p) => {
        const [gx, gy] = p.split(",").map(Number);
        const dx = gx - g.o, dy = gy - HAND_BASELINE; // turn around the middle of the letter's foot (`o` is half its width)
        return [(x + g.o + dx * cos - dy * sin) * k, (line * LINE_UNITS + HAND_BASELINE + dx * sin + dy * cos + lift) * k] as Pt;
      });
      if (pts.length) raw.push(pts);
    }
    x += g.o * 2 + LETTER_GAP;
  }
  if (raw.length === 0) return null;
  let lines = raw.slice(0, MAX_STROKES);
  const bounds = (ls: Pt[][]) => {
    const xs = ls.flatMap((l) => l.map((p) => p[0])), ys = ls.flatMap((l) => l.map((p) => p[1]));
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const total = (ls: Pt[][]) => ls.reduce((c, l) => c + l.length, 0);
  const rounded = lines.map(smooth);
  if (total(rounded) <= MAX_DRAWING_POINTS) lines = rounded;
  for (let tol = width / 6; total(lines) > MAX_DRAWING_POINTS && tol < 1e3; tol *= 1.6) lines = lines.map((l) => simplify(l, tol) as Pt[]);
  const b = bounds(lines), pad = width / 2 + 1;
  const strokes: Stroke[] = lines.map((l) => ({ color, width, points: l.map(([px, py]) => [r1(px - b.x0 + pad), r1(py - b.y0 + pad)] as [number, number]) }));
  return { strokes, w: r1(b.x1 - b.x0 + 2 * pad), h: r1(b.y1 - b.y0 + 2 * pad) };
}

/** A new handwritten-text prop at a place (its top-left corner), drawn by the pen where it appears. */
export function makeHandwriting(id: string, spec: HandSpec, color: string, at: { x: number; y: number }): DrawingProp | null {
  const l = layoutHandwriting(spec, color);
  if (!l) return null;
  return {
    id, kind: "drawing", x: r1(at.x), y: r1(at.y), w: l.w, h: l.h, vw: l.w, vh: l.h, strokes: l.strokes,
    alt: spec.text.slice(0, 200), hand: { ...spec, text: spec.text.slice(0, MAX_HAND_TEXT) },
    reveal: { style: "pen", speed: DEFAULT_PEN_SPEED },
  };
}

/** The fields to change on a handwritten prop when its text, size, font or color changes: the strokes are made again at their natural size, in the same place. */
export function restyleHandwriting(p: DrawingProp, patch: Partial<HandSpec> & { color?: string }): Record<string, unknown> | null {
  if (!p.hand) return null;
  const spec: HandSpec = { ...p.hand, ...patch, text: (patch.text ?? p.hand.text).slice(0, MAX_HAND_TEXT) };
  spec.size = Math.max(4, Math.min(500, spec.size));
  // an empty text keeps the old strokes until there is something to write
  const l = layoutHandwriting(spec, patch.color ?? p.strokes[0]?.color ?? "#111827");
  if (!l) return { hand: spec };
  return { hand: spec, strokes: l.strokes, w: l.w, h: l.h, vw: l.w, vh: l.h, alt: spec.text.slice(0, 200) };
}
