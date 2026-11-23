import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DiagramIndex } from "../diagram/elements";
import type { Rendered } from "../diagram/render";
import type { ElementKey } from "../model/presentation";
import { applyVisibility, type RevealMode } from "../diagram/apply";
import { describeKey } from "./describe";
import { paintElement } from "./paint";
import { isStrokeOnly } from "../diagram/svg/units";
import { unionRect } from "../diagram/geometry";

export interface Decoration {
  /** Group color per element. */
  colors: ReadonlyMap<ElementKey, string>;
  /** Group step number per element, drawn as a badge on the element. */
  numbers?: ReadonlyMap<ElementKey, number>;
  selected: ReadonlySet<ElementKey>;
  ungrouped: ReadonlySet<ElementKey>;
  /** Draw the amber boxes around ungrouped elements (SVG). The dashed amber outline is always on. */
  showUngrouped?: boolean;
  /** Elements of the group being edited; they get a tinted background. */
  active: ReadonlySet<ElementKey>;
}

interface Props {
  rendered: Rendered;
  /** Elements to show, or null to show everything. */
  visible?: ReadonlySet<ElementKey> | null;
  mode?: RevealMode;
  decoration: Decoration;
  onIndex(index: DiagramIndex): void;
  /** Click on an element. `additive` is true with shift, cmd, or ctrl. */
  onClickElement(key: ElementKey, additive: boolean): void;
  onClickEmpty(): void;
  /** Elements fully inside a dragged rectangle. */
  onMarquee(keys: ElementKey[], additive: boolean): void;
  /** Click on a group-number badge; `at` is the badge's centre in viewport pixels. */
  onBadgeClick?(key: ElementKey, at: { x: number; y: number }): void;
  /** An element (or the whole selection, when the element is part of it) was dragged onto a group card. */
  onDropOnGroup?(keys: ElementKey[], groupId: string): void;
  /** Drawn on top of the diagram inside the scrolling area, such as the active group's label. */
  overlay?: React.ReactNode;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const HIT_WIDTH = 14;
const MIN_ZOOM = 0.25, MAX_ZOOM = 4, ZOOM_STEP = 1.25;

/** Renders a Mermaid SVG and makes its elements clickable and decorated. */
export function DiagramView({ rendered, visible = null, mode = "instant", decoration, onIndex, onClickElement, onClickEmpty, onMarquee, onBadgeClick, onDropOnGroup, overlay }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<DiagramIndex | null>(null);
  const [zoom, setZoom] = useState(1);
  const baseWidth = useRef(0); // the SVG's width at zoom 1 (as laid out by the page), measured when leaving 1
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cb = useRef({ onClickElement, onClickEmpty, onMarquee, onIndex, onBadgeClick, onDropOnGroup, selected: decoration.selected, describe: (k: ElementKey) => (index ? describeKey(k, index) : k) });
  cb.current = { onClickElement, onClickEmpty, onMarquee, onIndex, onBadgeClick, onDropOnGroup, selected: decoration.selected, describe: (k: ElementKey) => (index ? describeKey(k, index) : k) };

  // Insert the SVG and build the element index.
  useLayoutEffect(() => {
    const el = host.current!;
    el.innerHTML = rendered.svg;
    const svg = el.querySelector("svg") as unknown as SVGElement;
    const idx = rendered.buildIndex(svg);
    addEdgeHitAreas(idx);
    makeFocusable(idx);
    setIndex(idx);
    cb.current.onIndex(idx);
  }, [rendered]);

  // Zoom: 1 is the diagram as laid out (fitted to the pane); other values scale that width. The SVG is not re-rendered.
  useLayoutEffect(() => {
    baseWidth.current = 0;
    setZoom(1);
  }, [rendered]);
  useLayoutEffect(() => {
    const svg = host.current?.querySelector("svg");
    if (!svg) return;
    if (zoom === 1) {
      svg.style.width = "";
      svg.style.maxWidth = "";
      return;
    }
    if (!baseWidth.current) baseWidth.current = svg.getBoundingClientRect().width;
    svg.style.maxWidth = "none";
    svg.style.width = `${baseWidth.current * zoom}px`;
  }, [zoom, index]);
  const zoomBy = (factor: number) => setZoom((z) => Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor)) * 100) / 100);
  const wheelRef = useRef(zoomBy);
  wheelRef.current = zoomBy;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Ctrl/Cmd + wheel (and a trackpad pinch) zooms; a plain wheel still scrolls the pane.
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      wheelRef.current(Math.exp(-e.deltaY * 0.0025));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // Apply colors, selection, and ungrouped markers.
  useEffect(() => {
    if (!index) return;
    for (const [key, { els, kind }] of index.elements) {
      const color = decoration.colors.get(key);
      const active = decoration.active.has(key);
      const ungrouped = decoration.ungrouped.has(key);
      paintElement(els, kind, { color, active, ungrouped, selected: decoration.selected.has(key) });
      for (const e of els) {
        if (color) {
          e.setAttribute("data-gc", "");
          e.style.setProperty("--gc", color); // used by the edge-label tint in CSS
        } else {
          e.removeAttribute("data-gc");
          e.style.removeProperty("--gc");
        }
        e.toggleAttribute("data-selected", decoration.selected.has(key));
        if (e === els[0]) e.setAttribute("aria-pressed", String(decoration.selected.has(key)));
        e.toggleAttribute("data-ungrouped", ungrouped);
        e.toggleAttribute("data-active", active);
      }
    }
  }, [index, decoration]);

  // Preview: show only the elements revealed so far. Hidden edges must not be clickable via their hit area either.
  useEffect(() => {
    if (!index) return;
    applyVisibility(index, visible ?? new Set(), mode, visible === null);
    host.current!.querySelectorAll<SVGElement>("[data-hit-for]").forEach((h) => {
      h.style.pointerEvents = visible && !visible.has(h.getAttribute("data-hit-for")!) ? "none" : "";
    });
  }, [index, visible, mode]);

  // Number badges: one per grouped element, in the group's color, hidden with the element in the preview.
  useEffect(() => {
    if (!index) return;
    return drawBadges(host.current!.querySelector("svg") as unknown as SVGSVGElement, index, decoration.numbers, decoration.colors, visible, (key, at) => cb.current.onBadgeClick?.(key, at), (key, ev) => startDrag(key, ev, () => cb.current.onBadgeClick?.(key, { x: ev.clientX, y: ev.clientY })));
  }, [index, decoration.numbers, decoration.colors, visible]);

  // Selection box (SVG only). An SVG shape can sit in a group whose clip-path crops anything drawn on it, so the outline on the
  // element itself would be cut off; a box drawn above the diagram, in diagram units, cannot be.
  useEffect(() => {
    if (!index?.bounds) return;
    return drawSelection(host.current!.querySelector("svg") as unknown as SVGSVGElement, index, decoration.selected, visible, "selection", (key, ev) => startDrag(key, ev));
  }, [index, decoration.selected, visible]);

  // Ungrouped elements (SVG only): an amber box, for the same reason as the selection box. Drawn first so the selection sits on top.
  useEffect(() => {
    if (!index?.bounds || !decoration.showUngrouped) return;
    return drawSelection(host.current!.querySelector("svg") as unknown as SVGSVGElement, index, decoration.ungrouped, visible, "ungrouped");
  }, [index, decoration.ungrouped, decoration.showUngrouped, visible]);

  // Dragging an element, or a badge, onto a group card moves it (with the rest of the selection, if it is part of it) to that group.
  const startDrag = (key: ElementKey, ev: MouseEvent, onPlainClick?: () => void) => {
    if (ev.button !== 0 || !cb.current.onDropOnGroup) return;
    const sx = ev.clientX, sy = ev.clientY;
    const keys = cb.current.selected.has(key) ? [...cb.current.selected] : [key];
    let ghost: HTMLDivElement | null = null;
    let target: Element | null = null;
    const setTarget = (t: Element | null) => {
      if (t === target) return;
      target?.removeAttribute("data-drop-target");
      target = t;
      target?.setAttribute("data-drop-target", "");
    };
    const move = (m: MouseEvent) => {
      if (!ghost) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
        ghost = document.createElement("div");
        ghost.className = "drag-ghost";
        ghost.textContent = keys.length === 1 ? cb.current.describe(keys[0]) : `${keys.length} elements`;
        document.body.append(ghost);
        document.body.classList.add("dragging-elements");
      }
      ghost.style.left = `${m.clientX + 12}px`;
      ghost.style.top = `${m.clientY + 12}px`;
      setTarget(document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-group-id]") ?? null);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (!ghost) return onPlainClick?.(); // never moved: an ordinary click
      const groupId = target?.getAttribute("data-group-id");
      ghost.remove();
      document.body.classList.remove("dragging-elements");
      setTarget(null);
      // the click that follows a drag must not select anything
      const swallow = (c: MouseEvent) => c.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      if (groupId) cb.current.onDropOnGroup!(keys, groupId);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const keyAt = (target: EventTarget | null): ElementKey | null => {
    if (!index || !(target instanceof Element)) return null;
    const hit = target.closest("[data-hit-for]");
    if (hit) return hit.getAttribute("data-hit-for");
    for (let n: Element | null = target; n && n !== host.current; n = n.parentElement) {
      const k = (n as SVGElement).dataset?.dpKey;
      if (k) return k;
    }
    return null;
  };

  const onMouseDown = (ev: React.MouseEvent) => {
    if (ev.button !== 0) return;
    const pressed = keyAt(ev.target);
    if (pressed) return startDrag(pressed, ev.nativeEvent);
    const box = host.current!.getBoundingClientRect();
    const sx = ev.clientX, sy = ev.clientY;
    const additive = ev.shiftKey || ev.metaKey || ev.ctrlKey;
    let dragged = false;
    const move = (m: MouseEvent) => {
      if (!dragged && Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return;
      dragged = true;
      setMarquee({ x: Math.min(sx, m.clientX) - box.left, y: Math.min(sy, m.clientY) - box.top, w: Math.abs(m.clientX - sx), h: Math.abs(m.clientY - sy) });
    };
    const up = (m: MouseEvent) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setMarquee(null);
      if (!dragged) return cb.current.onClickEmpty();
      const r = { l: Math.min(sx, m.clientX), r: Math.max(sx, m.clientX), t: Math.min(sy, m.clientY), b: Math.max(sy, m.clientY) };
      const inside: ElementKey[] = [];
      for (const [key, { els }] of index!.elements) {
        const b = unionRect(els);
        if (b && b.left >= r.l && b.right <= r.r && b.top >= r.t && b.bottom <= r.b) inside.push(key);
      }
      cb.current.onMarquee(inside, additive);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    ev.preventDefault();
  };

  // Keyboard: Tab to an element, Enter selects it alone, Space adds or removes it from the selection.
  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const key = (ev.target as SVGElement).dataset?.dpKey;
    if (!key) return;
    ev.preventDefault();
    cb.current.onClickElement(key, ev.key === " " || ev.shiftKey);
  };

  const onClick = (ev: React.MouseEvent) => {
    const key = keyAt(ev.target);
    if (key) cb.current.onClickElement(key, ev.shiftKey || ev.metaKey || ev.ctrlKey);
  };

  return (
    <div ref={box} className="diagram" onMouseDown={onMouseDown} onClick={onClick} onKeyDown={onKeyDown} style={{ position: "relative" }}>
      <div className="zoom-bar" data-testid="diagram-zoom" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <button className="small" aria-label="Zoom out" title="Zoom out (Ctrl/Cmd + wheel)" disabled={zoom <= MIN_ZOOM} onClick={() => zoomBy(1 / ZOOM_STEP)}>−</button>
        <button className="small" aria-label="Reset zoom" title="Back to fit" onClick={() => setZoom(1)} data-testid="diagram-zoom-level">{Math.round(zoom * 100)}%</button>
        <button className="small" aria-label="Zoom in" title="Zoom in (Ctrl/Cmd + wheel)" disabled={zoom >= MAX_ZOOM} onClick={() => zoomBy(ZOOM_STEP)}>+</button>
      </div>
      <div ref={host} className="diagram-host" />
      {overlay}
      {marquee && <div className="marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
    </div>
  );
}

/**
 * Tags every DOM element with its key (for click lookup) and adds a wide transparent
 * stroke next to each edge path so thin edges are easy to click.
 */
function addEdgeHitAreas(index: DiagramIndex) {
  for (const [key, { els, kind }] of index.elements) {
    for (const e of els) e.dataset.dpKey = key;
    // A Mermaid edge is one path. An SVG unit may hold several thin lines, and each one gets its own hit area.
    const lines = kind === "edge" ? [els.find((e) => LINE_TAGS.has(e.tagName.toLowerCase()))] : els.filter(isStrokeOnly);
    for (const line of lines) {
      if (!line?.parentNode) continue;
      const tagName = line.tagName.toLowerCase();
      const hit = document.createElementNS(SVG_NS, tagName);
      for (const a of ["d", "points", "x1", "y1", "x2", "y2", "transform"]) if (line.hasAttribute(a)) hit.setAttribute(a, line.getAttribute(a)!);
      hit.setAttribute("data-hit-for", key);
      hit.setAttribute("fill", "none");
      hit.setAttribute("stroke", "transparent");
      hit.setAttribute("stroke-width", String(HIT_WIDTH));
      // arrowheads are inherited from a parent group and scale with the stroke width, so they must not be drawn here
      for (const m of ["marker-start", "marker-mid", "marker-end"]) hit.setAttribute(m, "none");
      hit.setAttribute("pointer-events", "stroke");
      hit.style.cursor = "pointer";
      line.parentNode.insertBefore(hit, line.nextSibling);
    }
  }
}

const LINE_TAGS = new Set(["path", "line", "polyline"]);

/** Makes each element reachable by keyboard and named for screen readers. Labels are not separate tab stops. */
function makeFocusable(index: DiagramIndex) {
  for (const [key, { els, kind }] of index.elements) {
    const el = els[0];
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-pressed", "false");
    el.setAttribute("aria-label", `${kind === "edge" ? "Edge" : kind === "subgraph" ? "Subgraph" : "Node"} ${describeKey(key, index)}`);
  }
}

/** Where a badge goes, in screen pixels: an edge's midpoint, or the top-left corner of a node or subgraph. */
function badgeAnchor(els: SVGElement[], kind: string): DOMPoint | null {
  if (kind === "edge") {
    const path = els.find((e) => e.tagName.toLowerCase() === "path") as SVGPathElement | undefined;
    const m = path?.getScreenCTM();
    if (path && m) return path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(m);
    const b = unionRect(els); // a line or polyline: the middle of its box
    return b ? new DOMPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2) : null;
  }
  const b = unionRect(els);
  return b ? new DOMPoint(b.left, b.top) : null;
}

/** Draws the badges into the diagram's SVG and returns a function that removes them. */
function drawBadges(
  svg: SVGSVGElement,
  index: DiagramIndex,
  numbers: ReadonlyMap<ElementKey, number> | undefined,
  colors: ReadonlyMap<ElementKey, string>,
  visible: ReadonlySet<ElementKey> | null,
  onClick: (key: ElementKey, at: { x: number; y: number }) => void,
  onDown: (key: ElementKey, ev: MouseEvent) => void,
): () => void {
  const layer = document.createElementNS(SVG_NS, "g");
  layer.setAttribute("data-dp-badges", "");
  layer.setAttribute("pointer-events", "none");
  const inv = svg.getScreenCTM()?.inverse();
  if (numbers && inv) {
    const r = 9 * inv.a; // 9 screen pixels, in diagram units
    for (const [key, n] of numbers) {
      const entry = index.elements.get(key);
      if (!entry) continue;
      const p = badgeAnchor(entry.els, entry.kind)?.matrixTransform(inv);
      if (!p) continue;
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("data-badge-for", key);
      g.setAttribute("pointer-events", "auto");
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", `Group ${n} of ${describeKey(key, index)}: options`);
      g.style.cursor = "pointer";
      const open = () => {
        const b = g.getBoundingClientRect();
        onClick(key, { x: b.left + b.width / 2, y: b.top + b.height / 2 });
      };
      // Keep the diagram's own mouse handlers (marquee, deselect) out of it.
      g.addEventListener("mousedown", (ev) => { ev.stopPropagation(); onDown(key, ev); });
      g.addEventListener("click", (ev) => { ev.stopPropagation(); if (ev.detail > 0) return; open(); }); // a mouse click is handled by mousedown/up
      g.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        ev.stopPropagation();
        open();
      });
      if (visible && !visible.has(key)) g.setAttribute("opacity", "0");
      const c = document.createElementNS(SVG_NS, "circle");
      c.setAttribute("cx", String(p.x)); c.setAttribute("cy", String(p.y)); c.setAttribute("r", String(r));
      c.setAttribute("fill", colors.get(key) ?? "#475569");
      c.setAttribute("stroke", "#fff"); c.setAttribute("stroke-width", String(1.5 * inv.a));
      const t = document.createElementNS(SVG_NS, "text");
      t.setAttribute("x", String(p.x)); t.setAttribute("y", String(p.y));
      t.setAttribute("text-anchor", "middle"); t.setAttribute("dominant-baseline", "central");
      t.setAttribute("fill", "#fff"); t.setAttribute("font-weight", "700");
      t.setAttribute("font-size", String(11 * inv.a)); t.setAttribute("font-family", "system-ui, sans-serif");
      t.textContent = String(n);
      g.append(c, t);
      layer.append(g);
    }
  }
  svg.append(layer);
  return () => layer.remove();
}

const SELECT_PAD = 3, SELECT_COLOR = "#2563eb", UNGROUPED_COLOR = "#f59e0b";

/** Draws a box around each given element into the diagram's SVG and returns a function that removes them. */
function drawSelection(svg: SVGSVGElement, index: DiagramIndex, selected: ReadonlySet<ElementKey>, visible: ReadonlySet<ElementKey> | null, kind: "selection" | "ungrouped" = "selection", onGrab?: (key: ElementKey, ev: MouseEvent) => void): () => void {
  const color = kind === "selection" ? SELECT_COLOR : UNGROUPED_COLOR;
  const layer = document.createElementNS(SVG_NS, "g");
  layer.setAttribute(kind === "selection" ? "data-dp-selection" : "data-dp-ungrouped", "");
  layer.setAttribute("pointer-events", "none");
  const inv = svg.getScreenCTM()?.inverse();
  if (inv && selected.size) {
    const px = inv.a; // diagram units per screen pixel
    for (const key of selected) {
      const entry = index.elements.get(key);
      if (!entry || (visible && !visible.has(key))) continue;
      const b = unionRect(entry.els);
      if (!b) continue;
      const a = new DOMPoint(b.left, b.top).matrixTransform(inv), c = new DOMPoint(b.right, b.bottom).matrixTransform(inv);
      const r = document.createElementNS(SVG_NS, "rect");
      const pad = SELECT_PAD * px;
      r.setAttribute("x", String(a.x - pad)); r.setAttribute("y", String(a.y - pad));
      r.setAttribute("width", String(c.x - a.x + 2 * pad)); r.setAttribute("height", String(c.y - a.y + 2 * pad));
      r.setAttribute("rx", String(3 * px));
      r.setAttribute("fill", color); r.setAttribute("fill-opacity", kind === "selection" ? "0.08" : "0.18");
      r.setAttribute("stroke", color); r.setAttribute("stroke-width", String((kind === "selection" ? 2.5 : 1.5) * px));
      if (kind === "ungrouped") r.setAttribute("stroke-dasharray", `${5 * px} ${4 * px}`);
      r.setAttribute(kind === "selection" ? "data-selection-for" : "data-ungrouped-for", key);
      layer.append(r);
      if (kind === "selection" && onGrab) {
        // The border is a handle: pressing on it and dragging moves the selection onto a group card, like dragging the element.
        const h = r.cloneNode() as SVGRectElement;
        h.removeAttribute("data-selection-for");
        h.setAttribute("data-selection-handle", key);
        h.setAttribute("fill", "none"); h.setAttribute("stroke", "transparent"); h.setAttribute("stroke-dasharray", "none");
        h.setAttribute("stroke-width", String(12 * px));
        h.setAttribute("pointer-events", "stroke");
        h.style.cursor = "grab";
        h.addEventListener("mousedown", (ev) => { ev.stopPropagation(); ev.preventDefault(); onGrab(key, ev); });
        h.addEventListener("click", (ev) => ev.stopPropagation());
        layer.append(h);
      }
    }
  }
  svg.append(layer);
  return () => layer.remove();
}
