import { addPoint, pathD, type Point } from "../model/drawing";

const NS = "http://www.w3.org/2000/svg";

export interface SketchHooks {
  /** The strokes of the sketch so far (diagram units). */
  strokes: readonly { color: string; width: number; points: readonly Point[] }[];
  color: string;
  /** Pen width in diagram units. */
  width: number;
  /** A stroke was finished: the points of one press-drag-release. */
  onStroke(points: Point[]): void;
}

const style = (p: SVGPathElement, color: string, width: number) => {
  p.setAttribute("fill", "none");
  p.setAttribute("stroke", color);
  p.setAttribute("stroke-width", String(width));
  p.setAttribute("stroke-linecap", "round");
  p.setAttribute("stroke-linejoin", "round");
  p.setAttribute("pointer-events", "none");
};

/**
 * The drawing layer of the setup canvas (Phase 32): a transparent sheet over the whole diagram that takes the mouse (so nothing is
 * selected or panned while drawing), the strokes drawn so far, and the stroke being drawn. Points are in diagram units, so the sketch
 * follows zoom. The stroke is kept in the DOM while the mouse is down and handed over once, on release. Returns the cleanup.
 */
export function drawSketch(svg: SVGSVGElement, hooks: SketchHooks): () => void {
  const layer = document.createElementNS(NS, "g");
  layer.setAttribute("data-dp-sketch", "");
  const ctm = svg.getScreenCTM();
  if (!ctm || ctm.a === 0) return () => layer.remove();
  const inv = ctm.inverse();
  const unit = 1 / ctm.a;

  hooks.strokes.forEach((s, i) => {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", pathD(s.points));
    p.setAttribute("data-sketch-stroke", String(i));
    style(p, s.color, s.width);
    layer.append(p);
  });

  const sheet = document.createElementNS(NS, "rect");
  for (const [k, v] of [["x", -1e5], ["y", -1e5], ["width", 2e5], ["height", 2e5]] as const) sheet.setAttribute(k, String(v));
  sheet.setAttribute("fill", "transparent");
  sheet.setAttribute("pointer-events", "all");
  sheet.setAttribute("data-sketch-sheet", "");
  (sheet as SVGElement).style.cursor = 'url("/pen-cursor.png") 1 31, crosshair';
  layer.append(sheet);
  svg.append(layer);

  const at = (ev: MouseEvent): Point => {
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(inv);
    return [p.x, p.y];
  };
  let stop: (() => void) | null = null;
  sheet.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0) return;
    ev.stopPropagation(); // not a marquee or an element drag
    ev.preventDefault();
    let points: Point[] = [at(ev)];
    const live = document.createElementNS(NS, "path");
    style(live, hooks.color, hooks.width);
    live.setAttribute("data-sketch-live", "");
    live.setAttribute("d", pathD(points));
    layer.insertBefore(live, sheet);
    const move = (e: MouseEvent) => {
      points = addPoint(points, at(e), unit * 1.5);
      live.setAttribute("d", pathD(points));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      stop = null;
      live.remove();
      hooks.onStroke(points);
    };
    stop = up;
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  });

  return () => {
    // a redraw in the middle of a stroke must not lose it
    stop?.();
    layer.remove();
  };
}
