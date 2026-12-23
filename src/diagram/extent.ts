import { isPinned, type Prop } from "../model/effects";
import { linesOf } from "../model/textWrap";

const ROOT = /<svg\b[^>]*>/i;
const VIEWBOX = /\sviewBox\s*=\s*(["'])([^"']*)\1/i;
const MARGIN = 12;

/** A prop's box in diagram units. Text is an estimate (average glyph width), padded a little so a wide line is not cut off. */
export function propBox(p: Prop): { left: number; top: number; right: number; bottom: number } {
  if (p.kind !== "text") {
    const sh = p.kind === "shape" && p.shadow ? p.shadow : null;
    return { left: p.x + Math.min(0, sh?.dx ?? 0), top: p.y + Math.min(0, sh?.dy ?? 0), right: p.x + p.w + Math.max(0, sh?.dx ?? 0), bottom: p.y + p.h + Math.max(0, sh?.dy ?? 0) };
  }
  const lines = linesOf(p);
  const w = p.w ?? Math.max(1, ...lines.map((l) => l.length)) * p.fontSize * 0.62;
  return { left: p.x, top: p.y, right: p.x + w, bottom: p.y + lines.length * p.fontSize * 1.25 };
}

/**
 * Grows the diagram's viewBox so every prop is inside it. A prop outside the diagram's own area (a caption beside it, a logo in the
 * corner) would otherwise be cut off by the window. The viewBox only ever grows, and not at all when the props are already inside.
 * Everything that reads the viewBox (the pen layer, label placement, zoom) then sees the same, larger, canvas.
 */
export function extendViewBox(svg: string, props: readonly Prop[] | undefined): string {
  if (!props?.some((p) => !isPinned(p))) return svg;
  const root = ROOT.exec(svg)?.[0];
  const vb = root && VIEWBOX.exec(root);
  if (!root || !vb) return svg;
  const [x, y, w, h] = vb[2].trim().split(/[\s,]+/).map(Number);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return svg;
  let left = x, top = y, right = x + w, bottom = y + h;
  for (const p of props) {
    if (isPinned(p)) continue; // pinned to the window, not part of the diagram's area
    const b = propBox(p);
    if (b.left < left) left = b.left - MARGIN;
    if (b.top < top) top = b.top - MARGIN;
    if (b.right > right) right = b.right + MARGIN;
    if (b.bottom > bottom) bottom = b.bottom + MARGIN;
  }
  if (left === x && top === y && right === x + w && bottom === y + h) return svg;
  const next = root.replace(VIEWBOX, ` viewBox="${left} ${top} ${right - left} ${bottom - top}"`);
  return svg.replace(root, next);
}

/** The viewBox of an SVG text as {x, y, w, h}, or null when it has none. */
export function viewBoxOfText(svg: string): { x: number; y: number; w: number; h: number } | null {
  const root = ROOT.exec(svg)?.[0];
  const vb = root && VIEWBOX.exec(root);
  if (!vb) return null;
  const [x, y, w, h] = vb[2].trim().split(/[\s,]+/).map(Number);
  return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null;
}
