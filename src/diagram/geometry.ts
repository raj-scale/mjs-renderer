export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const CLIP_REF = /^url\(\s*['"]?#([^)'"]+)['"]?\s*\)$/;

/**
 * The part of an element that is actually on screen, in screen pixels. A shape inside a group with a `clip-path` is
 * cropped to the clip, and exports such as Cairo's put a shape's gradient or shadow in a clip much smaller than the
 * shape's own geometry; the plain bounding box would follow the invisible part. Each clipping ancestor's clip box
 * (its geometry's bounding box, taken in the ancestor's coordinate space) is intersected with the element's box.
 * Falls back to the plain box whenever a clip cannot be measured.
 */
export function visibleRect(el: Element): Box {
  const r = el.getBoundingClientRect();
  let box: Box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  for (let n = el.parentElement; n && n.localName !== "svg"; n = n.parentElement) {
    const id = CLIP_REF.exec(n.getAttribute("clip-path") ?? "")?.[1];
    const clip = id ? el.ownerDocument.getElementById(id) : null;
    const ctm = (n as unknown as SVGGraphicsElement).getScreenCTM?.();
    if (!clip || !ctm) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    try {
      for (const c of Array.from(clip.children)) {
        const b = (c as unknown as SVGGraphicsElement).getBBox();
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
      }
    } catch {
      continue;
    }
    if (!Number.isFinite(x0) || x1 <= x0 || y1 <= y0) continue;
    const pts = [new DOMPoint(x0, y0), new DOMPoint(x1, y0), new DOMPoint(x1, y1), new DOMPoint(x0, y1)].map((p) => p.matrixTransform(ctm));
    const cl = { left: Math.min(...pts.map((p) => p.x)), top: Math.min(...pts.map((p) => p.y)), right: Math.max(...pts.map((p) => p.x)), bottom: Math.max(...pts.map((p) => p.y)) };
    const next = { left: Math.max(box.left, cl.left), top: Math.max(box.top, cl.top), right: Math.min(box.right, cl.right), bottom: Math.min(box.bottom, cl.bottom) };
    if (next.right >= next.left && next.bottom >= next.top) box = next; // an empty intersection means the measure is wrong or nothing shows
  }
  return box;
}

/** The smallest box (screen pixels) containing every drawn part of an element, or null if none is drawn. */
export function unionRect(els: readonly Element[]): Box | null {
  let r: Box | null = null;
  for (const e of els) {
    const raw = e.getBoundingClientRect();
    if (raw.width <= 0 && raw.height <= 0) continue; // not drawn
    const b = visibleRect(e);
    r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : b;
  }
  return r;
}
