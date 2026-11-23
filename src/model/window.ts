/** Position and size of a floating window, in CSS pixels from the top-left of the screen. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_W = 240;
export const MIN_H = 120;
/** How much of the title bar must stay on screen so the window can always be grabbed. */
const GRAB = 60;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Keeps a window on screen: sized within the screen, and at least `GRAB` px of its top-left corner reachable. */
export function clampBox(b: Box, screen: { w: number; h: number }): Box {
  const w = Math.min(Math.max(b.w, MIN_W), Math.max(MIN_W, screen.w));
  const h = Math.min(Math.max(b.h, MIN_H), Math.max(MIN_H, screen.h));
  return {
    w,
    h,
    x: Math.min(Math.max(b.x, GRAB - w), screen.w - GRAB),
    y: Math.min(Math.max(b.y, 0), screen.h - GRAB),
  };
}

/** Reads a saved box. Anything that is not four finite numbers is ignored. */
export function parseBox(json: string | null): Box | null {
  if (!json) return null;
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    return finite(o.x) && finite(o.y) && finite(o.w) && finite(o.h) ? { x: o.x, y: o.y, w: o.w, h: o.h } : null;
  } catch {
    return null;
  }
}
