export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Snapped {
  x: number;
  y: number;
  /** The vertical and horizontal lines it snapped to, in diagram units, to draw as guides. */
  guideX?: number;
  guideY?: number;
}

/** The closest of `targets` to any of `points` within `limit`, as the shift to apply and the target line. */
function pull(points: number[], targets: number[], limit: number): { shift: number; line: number } | null {
  let best: { shift: number; line: number } | null = null;
  for (const p of points) for (const t of targets) if (Math.abs(t - p) <= limit && (!best || Math.abs(t - p) < Math.abs(best.shift))) best = { shift: t - p, line: t };
  return best;
}

/**
 * Snaps a box to the diagram's edges and centre lines: its left, middle or right to the diagram's left, middle or right (and
 * the same vertically), within `limit` diagram units. Each direction snaps on its own.
 */
export function snapFrame(f: Frame, bounds: Bounds, limit: number): Snapped {
  const cx = (bounds.left + bounds.right) / 2, cy = (bounds.top + bounds.bottom) / 2;
  const sx = pull([f.x, f.x + f.w / 2, f.x + f.w], [bounds.left, cx, bounds.right], limit);
  const sy = pull([f.y, f.y + f.h / 2, f.y + f.h], [bounds.top, cy, bounds.bottom], limit);
  return { x: f.x + (sx?.shift ?? 0), y: f.y + (sy?.shift ?? 0), guideX: sx?.line, guideY: sy?.line };
}
