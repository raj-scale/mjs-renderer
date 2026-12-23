const FLOW_TAGS = new Set(["path", "line", "polyline"]);

/**
 * The stroke an animation runs along. A Mermaid edge has one path (its label is not a stroke). An SVG arrow may be a
 * shaft plus short head strokes; the longest stroke is the shaft, so the head stays still.
 */
export function flowTarget(els: SVGElement[]): SVGElement | undefined {
  const strokes = els.filter((e) => FLOW_TAGS.has(e.tagName.toLowerCase()));
  if (strokes.length <= 1) return strokes[0];
  const size = (e: SVGElement) => {
    const b = (e as unknown as SVGGraphicsElement).getBBox?.();
    return b ? Math.hypot(b.width, b.height) : 0;
  };
  return strokes.reduce((best, e) => (size(e) > size(best) ? e : best));
}
