// Phase 65: the Morph slide transition, the pure part. The engine (`src/ui/morph.ts`) measures what is on screen in the slide being left
// and in the one arriving; this module decides what happens to each thing and what matrix carries it from one box to the other.

export interface Box { x: number; y: number; w: number; h: number }

/** How big a thing may get or shrink, so a sliver does not blow up to the window on the way. */
export const MORPH_MAX_SCALE = 8;
/** Boxes closer than this (in pixels) in position and size are the same place. */
export const SAME_PLACE = 0.75;

export interface MorphPlan {
  /** In both slides: it glides from `from` to `to`. `changed` when its look (colour, words) differs, so the old and new copies crossfade on the way. */
  moves: { id: string; from: Box; to: Box; changed: boolean; still: boolean }[];
  /** Only in the slide being left: it fades out. */
  leaving: string[];
  /** Only in the arriving slide: it fades in. */
  entering: string[];
}

export interface Measured { box: Box; look: string }

const samePlace = (a: Box, b: Box) => Math.abs(a.x - b.x) < SAME_PLACE && Math.abs(a.y - b.y) < SAME_PLACE && Math.abs(a.w - b.w) < SAME_PLACE && Math.abs(a.h - b.h) < SAME_PLACE;

/** What to do with every thing, by id. Things are matched by id and nothing else (never by how they look). */
export function planMorph(old: ReadonlyMap<string, Measured>, next: ReadonlyMap<string, Measured>): MorphPlan {
  const moves: MorphPlan["moves"] = [];
  const leaving: string[] = [];
  const entering: string[] = [];
  for (const [id, o] of old) {
    const n = next.get(id);
    if (!n) { leaving.push(id); continue; }
    moves.push({ id, from: o.box, to: n.box, changed: o.look !== n.look, still: samePlace(o.box, n.box) });
  }
  for (const id of next.keys()) if (!old.has(id)) entering.push(id);
  return { moves, leaving, entering };
}

export interface Matrix { a: number; d: number; tx: number; ty: number }

const clampScale = (s: number) => Math.min(MORPH_MAX_SCALE, Math.max(1 / MORPH_MAX_SCALE, Number.isFinite(s) ? s : 1));

/**
 * The matrix that, applied to a point of `to` (in the coordinates of one space with origin at (ox, oy) and `k` pixels to a unit), puts it
 * where the same point of `from` is. Starting an animation there and ending at the identity makes `to` glide in from `from`.
 * Boxes are in pixels; the result is in the space's own units. A box with no width or height keeps its scale at 1 on that axis.
 */
export function matrixBetween(from: Box, to: Box, space: { k: number; ox: number; oy: number } = { k: 1, ox: 0, oy: 0 }): Matrix {
  const a = to.w > 0.5 && from.w > 0.5 ? clampScale(from.w / to.w) : 1;
  const d = to.h > 0.5 && from.h > 0.5 ? clampScale(from.h / to.h) : 1;
  // screen: p_from = from.xy + a * (p_to - to.xy);  in units: u = (p - o) / k
  const tx = ((from.x - space.ox) - a * (to.x - space.ox)) / space.k;
  const ty = ((from.y - space.oy) - d * (to.y - space.oy)) / space.k;
  return { a, d, tx, ty };
}

/** The same as a CSS `matrix(...)`. */
export const cssMatrix = (m: Matrix) => `matrix(${m.a}, 0, 0, ${m.d}, ${m.tx}, ${m.ty})`;
export const IDENTITY: Matrix = { a: 1, d: 1, tx: 0, ty: 0 };

/** A morph is wanted when the arriving slide asks for it, the presenter has not switched transitions off, and the slide is a different one. */
export function morphWanted(args: { effect: string | undefined; switchedOff: boolean; sameSlide: boolean; instant: boolean; reducedMotion: boolean }): boolean {
  return args.effect === "morph" && !args.switchedOff && !args.sameSlide && !args.instant && !args.reducedMotion;
}
