// Phase 64: the overlap lint. Pure: it works on boxes measured from a rendered step (see `src/preview/entry.ts`), so it can be tested
// without a browser. Everything is in the canvas's own units (the 1600x900 stage a slide is drawn on).

export interface Rect { x: number; y: number; w: number; h: number }

/** One thing on screen at a step: a box (a card, a label, a text, a picture), a line (an arrow), or a pinned item in a window corner. */
export interface Unit {
  id: string;
  kind: "box" | "line" | "pinned";
  rect: Rect;
  /** A box: the union of its shapes, and the union of its texts, when it has both (to see a text spilling out of its card). */
  shapes?: Rect | null;
  texts?: Rect | null;
  /** A box that carries words (a text, or a card with text). Only boxes with words are checked against each other: layered shapes (a badge on a card, a bar behind a cover) overlap on purpose. */
  text?: boolean;
  /** The biggest shape is a circle, an ellipse or a polygon (a Mermaid diamond): its box has empty corners, so an arrow is not checked against it. */
  curved?: boolean;
  /** A line: points along it. */
  samples?: readonly (readonly [number, number])[];
}

export interface StepMeasure { step: number; name: string; units: readonly Unit[] }

export type FindingCode = "overlap" | "crosses" | "outside" | "overflow";
export interface Finding { step: number; stepName: string; code: FindingCode; items: string[]; message: string }

/** Two boxes overlap when they share at least this part of the smaller one (less is a touch), and neither holds the other. */
export const OVERLAP_MIN_SHARE = 0.03;
/** Sharing this much of the smaller box means it sits inside the other, which is how a label sits on a card or a card on a panel. */
export const CONTAINED_SHARE = 0.9;
/** Overlaps smaller than this area (canvas units squared) are hairlines. */
export const OVERLAP_MIN_AREA = 36;
/** An overlap thinner than this (in its smaller side) is a rounding or a glow edge, not a collision. */
export const OVERLAP_MIN_THICKNESS = 8;
/** An arrow is checked against cards at least this large; a small label pill sits on its arrow by design. */
export const CROSS_MIN_AREA = 4000;
/** An arrow crosses a card when this many of its points (about 4 units apart) are inside the card shrunk by `CROSS_INSET`. */
export const CROSS_MIN_SAMPLES = 3;
export const CROSS_INSET = 5;
/** Things reaching past the canvas by more than this are reported. */
export const OUTSIDE_TOLERANCE = 2;
/** A text sticking out of its card by more than this is reported. */
export const OVERFLOW_TOLERANCE = 3;

const area = (r: Rect) => Math.max(0, r.w) * Math.max(0, r.h);
function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
const inside = (r: Rect, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
const shrink = (r: Rect, d: number): Rect => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d });
/** The parts of one element (a card's frame, its icon, its text) share a key: `g:n-A#1`, `g:n-A#2`. They are never checked against each other. */
const keyOf = (id: string) => id.replace(/#\d+$/, "");
const round = (n: number) => Math.round(n);
const where = (r: Rect) => `(${round(r.x)},${round(r.y)} ${round(r.w)}x${round(r.h)})`;

/** The findings for one step of a slide drawn on a `canvas` of this size. */
export function lintStep(m: StepMeasure, canvas: { w: number; h: number }): Finding[] {
  const out: Finding[] = [];
  const add = (code: FindingCode, items: string[], message: string) => out.push({ step: m.step, stepName: m.name, code, items, message });
  const canvasArea = canvas.w * canvas.h;
  const boxes = m.units.filter((u) => u.kind !== "line");
  const lines = m.units.filter((u) => u.kind === "line");

  for (const u of m.units) {
    if (area(u.rect) >= CONTAINED_SHARE * canvasArea) continue; // a backdrop covers the canvas on purpose
    const over = Math.max(-u.rect.x, -u.rect.y, u.rect.x + u.rect.w - canvas.w, u.rect.y + u.rect.h - canvas.h);
    if (over > OUTSIDE_TOLERANCE) add("outside", [u.id], `${u.id} reaches ${round(over)} past the edge of the slide ${where(u.rect)}.`);
  }

  for (const u of boxes) {
    if (!u.shapes || !u.texts) continue;
    const s = u.shapes, t = u.texts;
    // a text is meant to be inside the shape when its middle is, and the shape is clearly bigger than it
    if (!inside(s, t.x + t.w / 2, t.y + t.h / 2) || area(s) < 1.5 * area(t)) continue;
    const spill = Math.max(s.x - t.x, s.y - t.y, t.x + t.w - (s.x + s.w), t.y + t.h - (s.y + s.h));
    if (spill > OVERFLOW_TOLERANCE) add("overflow", [u.id], `Text in ${u.id} sticks out of its box by ${round(spill)} ${where(t)}.`);
  }

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (keyOf(a.id) === keyOf(b.id) || !(a.text || a.texts) || !(b.text || b.texts)) continue;
      const hit = intersect(a.rect, b.rect);
      if (!hit) continue;
      const share = area(hit) / Math.max(1, Math.min(area(a.rect), area(b.rect)));
      if (area(hit) < OVERLAP_MIN_AREA || Math.min(hit.w, hit.h) < OVERLAP_MIN_THICKNESS || share < OVERLAP_MIN_SHARE || share >= CONTAINED_SHARE) continue;
      add("overlap", [a.id, b.id], `${a.id} and ${b.id} overlap by ${round(hit.w)}x${round(hit.h)} at ${where(hit)}.`);
    }
  }

  // a box that holds two or more other boxes is a container (a Mermaid subgraph, a panel): arrows run inside it by design
  const holds = (c: Unit) => boxes.filter((o) => o !== c && keyOf(o.id) !== keyOf(c.id) && (() => { const h = intersect(c.rect, o.rect); return !!h && area(h) >= CONTAINED_SHARE * area(o.rect); })()).length;
  for (const l of lines) {
    for (const b of boxes) {
      if (b.kind !== "box" || area(b.rect) < CROSS_MIN_AREA || keyOf(b.id) === keyOf(l.id) || b.curved || holds(b) >= 2) continue;
      const core = shrink(b.rect, CROSS_INSET);
      if (core.w <= 0 || core.h <= 0) continue;
      const n = (l.samples ?? []).filter(([x, y]) => inside(core, x, y)).length;
      if (n >= CROSS_MIN_SAMPLES) add("crosses", [l.id, b.id], `${l.id} runs through ${b.id} ${where(b.rect)}.`);
    }
  }
  return out;
}

/** The findings for every measured step. */
export function lintSlide(steps: readonly StepMeasure[], canvas: { w: number; h: number }): Finding[] {
  return steps.flatMap((s) => lintStep(s, canvas));
}

/** Findings that repeat from step to step (the cumulative reveal keeps what was shown) are listed once, at the first step they appear. */
export function newFindings(all: readonly Finding[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of all) {
    const key = `${f.code}|${[...f.items].sort().join("|")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}
