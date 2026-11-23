/**
 * Splits a sanitised SVG into the units a presenter reveals one group at a time. Pure over the DOM (attributes
 * and structure only, no layout), so it runs the same in jsdom and in the browser.
 *
 * A unit is a set of leaf paint nodes. Every leaf belongs to at most one unit, and reveal toggles opacity on the
 * leaves only, never on an ancestor `<g>`, so a visible unit can sit inside a group whose other parts are hidden.
 */
import type { ElementKey } from "../../model/presentation";

export interface SvgUnit {
  key: ElementKey;
  /** "edge" when every leaf is a stroke-only line or path (an arrow or connector, including one drawn as a shaft plus head strokes), otherwise "node". */
  kind: "node" | "edge";
  leaves: SVGElement[];
}

export interface SvgUnits {
  units: SvgUnit[];
  /** Leaves that belong to no unit (the background) and stay visible. */
  fixed: SVGElement[];
}

const LEAF = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "image", "use"]);
const STROKE_ONLY_TAGS = new Set(["path", "line", "polyline"]);
/** Elements that never draw by themselves. */
const NON_RENDERING = new Set(["defs", "metadata", "title", "desc", "style", "script", "mask", "clippath", "marker", "lineargradient", "radialgradient", "pattern", "symbol", "filter", "mpath"]);

const tag = (el: Element) => el.localName.toLowerCase();
const kids = (el: Element) => Array.from(el.children).filter((c): c is SVGElement => !NON_RENDERING.has(tag(c)) && c.namespaceURI === el.namespaceURI);
const isLeaf = (el: Element) => LEAF.has(tag(el));
const isGroup = (el: Element) => tag(el) === "g" || tag(el) === "a" || tag(el) === "switch";

/** The original id of an element. The renderer prefixes ids per copy and keeps the original in `data-dp-id`. */
export const idOf = (el: Element): string | null => el.getAttribute("data-dp-id") ?? el.getAttribute("id");

/** The element's own `fill` or the nearest ancestor's, as written (attribute or inline style). */
function inheritedPaint(el: Element, prop: "fill" | "stroke"): string | null {
  for (let n: Element | null = el; n && tag(n) !== "svg"; n = n.parentElement) {
    const fromStyle = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(n.getAttribute("style") ?? "")?.[1]?.trim();
    const v = fromStyle ?? n.getAttribute(prop);
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

/** An open line or path that is drawn with a stroke and no fill: an arrow or connector. */
export function isStrokeOnly(el: Element): boolean {
  if (!STROKE_ONLY_TAGS.has(tag(el))) return false;
  const fill = inheritedPaint(el, "fill");
  const stroke = inheritedPaint(el, "stroke");
  return (tag(el) === "line" || fill === "none" || fill === "transparent") && !!stroke && stroke !== "none";
}

function num(v: string | null, whole: number): number | null {
  if (v === null) return null;
  const m = /^\s*(-?[\d.]+)\s*(%|px)?\s*$/.exec(v);
  if (!m) return null;
  return m[2] === "%" ? (parseFloat(m[1]) / 100) * whole : parseFloat(m[1]);
}

/** A rect that covers (nearly) the whole canvas with no transform: the page background. */
export function isBackground(el: Element, viewBox: { x: number; y: number; w: number; h: number }): boolean {
  if (tag(el) !== "rect" || el.hasAttribute("transform")) return false;
  const x = num(el.getAttribute("x") ?? "0", viewBox.w) ?? 0, y = num(el.getAttribute("y") ?? "0", viewBox.h) ?? 0;
  const w = num(el.getAttribute("width"), viewBox.w), h = num(el.getAttribute("height"), viewBox.h);
  if (w === null || h === null) return false;
  const slack = 0.02;
  return x <= viewBox.x + viewBox.w * slack && y <= viewBox.y + viewBox.h * slack && w >= viewBox.w * (1 - slack) && h >= viewBox.h * (1 - slack);
}

function viewBoxOf(svg: Element) {
  const [x, y, w, h] = (svg.getAttribute("viewBox") ?? "0 0 100 100").trim().split(/[\s,]+/).map(Number);
  return { x, y, w, h };
}

/** All leaves at or under `el`, in document order. */
function leavesOf(el: Element): SVGElement[] {
  if (isLeaf(el)) return [el as SVGElement];
  return kids(el).flatMap(leavesOf);
}

/** Index path from the root, as `p:2.0.3`. Only counts rendering children, so stray metadata does not shift it. */
function pathKey(el: Element, root: Element): ElementKey {
  const parts: number[] = [];
  for (let n: Element = el; n !== root && n.parentElement; n = n.parentElement) parts.unshift(kids(n.parentElement).indexOf(n as SVGElement));
  return `p:${parts.join(".")}`;
}

export function buildUnits(svg: Element): SvgUnits {
  const vb = viewBoxOf(svg);
  const counts = new Map<string, number>();
  svg.querySelectorAll("[id], [data-dp-id]").forEach((e) => counts.set(idOf(e)!, (counts.get(idOf(e)!) ?? 0) + 1));
  const keyOf = (el: Element): ElementKey => {
    const id = idOf(el);
    return id && counts.get(id) === 1 && !id.includes(" ") ? `g:${id}` : pathKey(el, svg);
  };

  // Rule 1: the content root is found by going down through wrappers that hold a single group.
  let root: Element = svg;
  for (;;) {
    const k = kids(root);
    if (k.length === 1 && isGroup(k[0]) && !isLeaf(k[0])) root = k[0];
    else break;
  }

  const units: SvgUnit[] = [];
  const fixed: SVGElement[] = [];
  const used = new Set<string>();
  const add = (key: ElementKey, leaves: SVGElement[]) => {
    if (!leaves.length) return;
    let k = key;
    for (let i = 2; used.has(k); i++) k = `${key}#${i}`; // an id reused for a split group's own leaves
    used.add(k);
    units.push({ key: k, kind: leaves.every(isStrokeOnly) ? "edge" : "node", leaves });
  };

  const visit = (el: SVGElement) => {
    if (isLeaf(el)) {
      if (isBackground(el, vb)) fixed.push(el);
      else add(keyOf(el), [el]);
      return;
    }
    if (!isGroup(el)) return;
    const children = kids(el);
    const childGroups = children.filter((c) => isGroup(c) && !isLeaf(c));
    const ownLeaves = children.filter(isLeaf);
    // Rule 3: a group of groups that carry ids is a layout, not one picture: its own parts are one unit, each child group is processed the same way.
    if (childGroups.filter((g) => idOf(g)).length >= 2) {
      add(keyOf(el), ownLeaves.flatMap(leavesOf));
      childGroups.forEach(visit);
      return;
    }
    // Rule 4: a bundle of connectors becomes one unit per connector.
    if (childGroups.length === 0 && ownLeaves.length >= 2 && ownLeaves.every(isStrokeOnly)) {
      ownLeaves.forEach((l) => add(keyOf(l), [l]));
      return;
    }
    add(keyOf(el), leavesOf(el));
  };

  // Rule 2: each child of the content root is a unit (or, for a layout group, several).
  kids(root).forEach(visit);
  return { units, fixed };
}
