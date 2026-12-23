import { useLayoutEffect, useRef } from "react";
import { canvasImageProp, elementToProp, TRANSPARENT, type Template } from "../model/template";
import { drawProp } from "./propLayer";

const NS = "http://www.w3.org/2000/svg";

/**
 * A template drawn the way a slide made from it looks: the background, then every element in order. `urls` maps a template image's file name to
 * something the browser can show. With `selected`, that element gets a dashed frame; `onPick` and `onGrab` make the elements clickable and draggable.
 */
export function TemplatePreview({ template, urls, selected, onPick, onGrab, className }: {
  template: Template;
  urls: Readonly<Record<string, string>>;
  selected?: string | null;
  onPick?(id: string | null): void;
  /** A press on an element: the editor starts a drag from the pointer event. */
  onGrab?(id: string, e: PointerEvent, svg: SVGSVGElement): void;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    svg.replaceChildren();
    const { width, height, background } = template.canvas;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const bg = document.createElementNS(NS, "rect");
    for (const [k, v] of [["x", 0], ["y", 0], ["width", width], ["height", height]] as const) bg.setAttribute(k, String(v));
    if (background === TRANSPARENT) {
      // nothing is behind a transparent template: a light chequerboard shows where it is see-through
      const size = Math.max(8, width / 40);
      const defs = document.createElementNS(NS, "defs");
      defs.innerHTML = `<pattern id="tpl-check" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse"><rect width="${size * 2}" height="${size * 2}" fill="#ffffff"/><rect width="${size}" height="${size}" fill="#e5e7eb"/><rect x="${size}" y="${size}" width="${size}" height="${size}" fill="#e5e7eb"/></pattern>`;
      svg.append(defs);
      bg.setAttribute("fill", "url(#tpl-check)");
    } else bg.setAttribute("fill", background);
    bg.setAttribute("data-template-bg", "");
    svg.append(bg);
    const picture = canvasImageProp(template);
    if (picture) { const g = drawProp(picture, urls); g.setAttribute("data-template-bg-image", ""); svg.append(g); }
    const layer = document.createElementNS(NS, "g");
    for (const [id, e] of Object.entries(template.elements)) {
      const g = drawProp(elementToProp(id, e), urls);
      g.setAttribute("data-element", id);
      if (onGrab) g.style.cursor = "move";
      layer.append(g);
    }
    svg.append(layer);
    if (selected && layer.querySelector(`[data-element="${CSS.escape(selected)}"]`)) {
      const b = (layer.querySelector(`[data-element="${CSS.escape(selected)}"]`) as SVGGraphicsElement).getBBox();
      const frame = document.createElementNS(NS, "rect");
      const pad = Math.max(2, width / 300);
      for (const [k, v] of [["x", b.x - pad], ["y", b.y - pad], ["width", b.width + 2 * pad], ["height", b.height + 2 * pad]] as const) frame.setAttribute(k, String(v));
      frame.setAttribute("fill", "none");
      frame.setAttribute("stroke", "#2563eb");
      frame.setAttribute("stroke-width", String(Math.max(1.5, width / 400)));
      frame.setAttribute("stroke-dasharray", `${pad * 3} ${pad * 2}`);
      frame.setAttribute("pointer-events", "none");
      frame.setAttribute("data-template-frame", "");
      svg.append(frame);
    }
  }, [template, urls, selected, onGrab]);

  return (
    <svg
      ref={ref}
      className={className}
      xmlns={NS}
      role="img"
      aria-label={`Preview of the template ${template.title}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={(e) => {
        if (!onPick) return;
        const el = (e.target as Element).closest("[data-element]");
        const id = el?.getAttribute("data-element") ?? null;
        onPick(id);
        if (id && onGrab && ref.current) onGrab(id, e.nativeEvent, ref.current);
      }}
    />
  );
}
