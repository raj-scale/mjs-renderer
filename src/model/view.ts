export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 1.25;

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(z) ? z : 1));

/** Zoom factor after a wheel gesture. Smooth for trackpad pinch (small deltas), steady for mouse wheels. */
export const zoomFromWheel = (zoom: number, deltaY: number) => clampZoom(zoom * Math.exp(-deltaY * 0.0025));

/**
 * Scroll position that keeps the content under a viewport point fixed while zooming.
 * `point` is the pointer position in the viewport; `origin` is where the content starts on the page
 * (the canvas padding, which does not scale). The content point under `point` is (scroll + point - origin) / oldZoom.
 */
export function scrollAfterZoom(scroll: number, point: number, oldZoom: number, newZoom: number, origin = 0) {
  return ((scroll + point - origin) / oldZoom) * newZoom + origin - point;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const unionRects = (rects: readonly Rect[]): Rect | null =>
  rects.length === 0
    ? null
    : rects.reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }));

/** How far to scroll along one axis so that [start, end] (viewport pixels) is inside the viewport with a margin. */
function shiftAxis(start: number, end: number, size: number, margin: number): number {
  if (start >= margin && end <= size - margin) return 0; // already in view
  if (end - start > size - 2 * margin) return start - margin; // too big: show the start
  return (start + end) / 2 - size / 2; // otherwise centre it
}

/**
 * Where to scroll so the newest group is in view, or null if it already is.
 * `all` is the box around every element of the group (viewport pixels); `primary` is the box around its
 * nodes and subgraphs only. Edges are long connectors, so when the whole group cannot fit, the nodes are
 * what matter most. If neither fits, the start of the nodes is shown.
 */
export function revealScrollTarget(
  all: Rect | null,
  primary: Rect | null,
  viewport: { width: number; height: number },
  scroll: { x: number; y: number },
  margin = 48,
): { x: number; y: number } | null {
  if (!all) return null;
  const fits = (r: Rect) => r.right - r.left <= viewport.width - 2 * margin && r.bottom - r.top <= viewport.height - 2 * margin;
  const target = fits(all) ? all : primary ?? all;
  const dx = shiftAxis(target.left, target.right, viewport.width, margin);
  const dy = shiftAxis(target.top, target.bottom, viewport.height, margin);
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  return { x: Math.max(0, scroll.x + dx), y: Math.max(0, scroll.y + dy) };
}

/** Slow start, fast middle, slow end. `t` runs 0 to 1. */
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Milliseconds for a glide over `distance` pixels: long enough to read as movement, capped so it never drags. */
export const glideDuration = (distance: number) => Math.min(1100, Math.max(450, 400 + Math.abs(distance) * 0.5));

/** Milliseconds for one zoom step. */
export const ZOOM_ANIMATION_MS = 280;
export const RESET_ANIMATION_MS = 450;

/**
 * The canvas is as wide as the window or the diagram plus padding, whichever is larger, and the diagram is
 * centred in it. So the diagram's left edge sits at this offset from the left of the page.
 */
export const centeredOrigin = (size: number, viewport: number, pad: number) => (Math.max(viewport, size + 2 * pad) - size) / 2;

/** Largest scroll position along one axis. */
export const maxScroll = (size: number, viewport: number, pad: number) => Math.max(0, Math.max(viewport, size + 2 * pad) - viewport);

/** Scroll position that shows the middle of the diagram in the middle of the window (0 when it fits). */
export const centeredScroll = (size: number, viewport: number, pad: number) => maxScroll(size, viewport, pad) / 2;

/**
 * Scroll position along one axis that keeps the part of a centred diagram under a viewport point where it is
 * while the diagram changes from `oldSize` to `newSize` pixels. Works when zooming makes the diagram cross from
 * fitting in the window to overflowing it, because the origin is recomputed for each size.
 */
export function scrollAfterCenteredZoom(scroll: number, point: number, oldSize: number, newSize: number, viewport: number, pad: number) {
  const along = (scroll + point - centeredOrigin(oldSize, viewport, pad)) / oldSize; // 0..1 across the diagram
  const target = centeredOrigin(newSize, viewport, pad) + along * newSize - point;
  return Math.min(maxScroll(newSize, viewport, pad), Math.max(0, target));
}
