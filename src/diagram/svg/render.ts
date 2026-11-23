import type { DiagramElement, DiagramIndex } from "../elements";
import type { Rendered } from "../render";
import { buildUnits, idOf, type SvgUnit } from "./units";
import { sanitizeSvg } from "./sanitize";
import { unionRect } from "../geometry";

/** SVG diagrams have no layout flip and no node dragging: those rewrite Mermaid source or need node boxes. */
export const SVG_CAPABILITIES = { flip: false, reposition: false } as const;

let seq = 0;

/**
 * Gives every id a prefix and fixes every reference to it, keeping the original in `data-dp-id`. The same
 * diagram is inlined several times on the control screen, and ids must be unique per document; prefixed ids also
 * cannot shadow page properties. References handled: `url(#x)` in attributes, styles and style sheets, `href`
 * and `xlink:href`, and `#x` selectors in style sheets.
 */
export function prefixIds(root: Element, prefix: string) {
  const ids = new Set<string>();
  root.querySelectorAll("[id]").forEach((e) => ids.add(e.getAttribute("id")!));
  if (root.hasAttribute("id")) ids.add(root.getAttribute("id")!);
  const fix = (v: string) => v.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (m, q, id) => (ids.has(id) ? `url(${q}#${prefix}${id}${q})` : m));
  const all = [root, ...Array.from(root.querySelectorAll("*"))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name === "id") continue;
      if ((attr.name === "href" || attr.name === "xlink:href") && attr.value.startsWith("#") && ids.has(attr.value.slice(1))) attr.value = `#${prefix}${attr.value.slice(1)}`;
      else if (/url\(/i.test(attr.value)) attr.value = fix(attr.value);
    }
  }
  for (const style of Array.from(root.querySelectorAll("style"))) {
    style.textContent = fix(style.textContent ?? "").replace(/#([A-Za-z_][\w-]*)/g, (m, id) => (ids.has(id) ? `#${prefix}${id}` : m));
  }
  for (const el of all) {
    const id = el.getAttribute("id");
    if (id === null) continue;
    el.setAttribute("data-dp-id", id);
    el.setAttribute("id", prefix + id);
  }
}

/**
 * Whether a stroke is an open line (an arrow, a connector) rather than the outline of a shape. Needs layout, so it
 * runs in the browser and not in `buildUnits`. A closed outline ends where it began; a connector does not.
 * Returns undefined when the stroke cannot be measured (not drawn), so the caller keeps its first guess.
 */
export function isOpenStroke(el: SVGElement): boolean | undefined {
  const g = el as unknown as SVGGeometryElement;
  try {
    const box = g.getBBox();
    const diag = Math.hypot(box.width, box.height);
    if (!(diag > 0)) return undefined;
    if (el.localName === "line") return true;
    if (typeof g.getTotalLength !== "function" || typeof g.getPointAtLength !== "function") return undefined;
    const start = g.getPointAtLength(0), end = g.getPointAtLength(g.getTotalLength());
    return Math.hypot(end.x - start.x, end.y - start.y) > 0.25 * diag;
  } catch {
    return undefined;
  }
}

/**
 * Drops leading units that cover (nearly) the whole canvas: the background, when it is not a plain rect (a gradient path
 * inside a clip group, say). It stays drawn, always visible, and is not selectable. Needs layout, so it runs in the browser.
 * Never drops everything: a diagram that is one big shape keeps it.
 */
export function withoutBackground(units: SvgUnit[], svg: Element, measuring = false): SvgUnit[] {
  if (!measuring && !(svg.getBoundingClientRect().width > 0)) {
    // Not laid out (the control screen's full-diagram overlay is hidden while it is closed), so measure a copy placed off screen.
    // Without this the background would be counted as an element there and the presentation would be reported as not playable.
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;visibility:hidden;pointer-events:none";
    const copy = svg.cloneNode(true) as Element;
    host.append(copy);
    document.body.append(host);
    try {
      const all = buildUnits(copy).units;
      return units.slice(all.length - withoutBackground(all, copy, true).length);
    } finally {
      host.remove();
    }
  }
  const canvas = svg.getBoundingClientRect();
  const slack = 0.03;
  const covers = (u: SvgUnit) => {
    const b = unionRect(u.leaves);
    return !!b && b.left <= canvas.left + canvas.width * slack && b.right >= canvas.right - canvas.width * slack && b.top <= canvas.top + canvas.height * slack && b.bottom >= canvas.bottom - canvas.height * slack;
  };
  let n = 0;
  while (n < units.length - 1 && covers(units[n])) n++;
  return units.slice(n);
}

/** A short name for a unit: its text, else its id as words, else "Shape N" or "Arrow N". */
export function labelOf(unit: SvgUnit, position: number): string {
  const text = unit.leaves.filter((l) => l.localName === "text").map((l) => (l.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
  if (text) return text.length > 32 ? `${text.slice(0, 31)}…` : text;
  const own = unit.key.startsWith("g:") ? unit.key.slice(2).replace(/#\d+$/, "") : idOf(unit.leaves[0]);
  if (own) return own.replace(/[-_]+/g, " ");
  return `${unit.kind === "edge" ? "Arrow" : "Shape"} ${position + 1}`;
}

/** Sanitises and renders SVG source. Throws a readable Error when it cannot be used. */
export function renderSvg(source: string): Rendered {
  const { svg, warnings } = sanitizeSvg(source);
  const renderId = `dps${seq++}`;
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  prefixIds(root, `${renderId}-`);
  return {
    svg: new XMLSerializer().serializeToString(root),
    warnings,
    capabilities: SVG_CAPABILITIES,
    buildIndex(el) {
      const { units: found } = buildUnits(el);
      const units = withoutBackground(found, el);
      // Units made only of strokes are candidates for arrows; one whose longest stroke closes on itself is a shape's outline.
      for (const u of units) {
        if (u.kind !== "edge") continue;
        const strokes = u.leaves.filter((l) => l.localName !== "text");
        const longest = strokes.reduce<SVGElement | undefined>((best, l) => {
          const size = (e: SVGElement) => { try { const b = (e as unknown as SVGGraphicsElement).getBBox(); return Math.hypot(b.width, b.height); } catch { return 0; } };
          return !best || size(l) > size(best) ? l : best;
        }, undefined);
        if (longest && isOpenStroke(longest) === false) u.kind = "node";
      }
      const elements = new Map<string, DiagramElement>();
      const labels = new Map<string, string>();
      units.forEach((u, i) => {
        elements.set(u.key, { key: u.key, kind: u.kind, els: u.leaves });
        labels.set(u.key, labelOf(u, i));
      });
      const [x, y, w, h] = (el.getAttribute("viewBox") ?? "0 0 0 0").trim().split(/[\s,]+/).map(Number);
      const index: DiagramIndex = { elements, structure: { edges: new Map(), subgraphs: new Map() }, labels, bounds: { left: x, top: y, right: x + w, bottom: y + h } };
      return index;
    },
  };
}
