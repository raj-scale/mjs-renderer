import type { Prop } from "../model/effects";
import { snapFrame, type Bounds } from "../model/snap";

const NS = "http://www.w3.org/2000/svg";
const ACCENT = "#2563eb";
const VIOLET = "#7c3aed";
const HANDLE_PX = 9;
const SNAP_PX = 6;
const MIN_PX = 12;

export type Patch = Record<string, unknown>;

export interface EditorHooks {
  props: readonly Prop[];
  /** Number path of each prop, drawn as a violet badge. */
  numbers?: ReadonlyMap<string, string>;
  /** Props marked with a dashed violet outline (those of the selected prop group). */
  highlight?: ReadonlySet<string>;
  selectedId: string | null;
  onSelect(id: string): void;
  /** The final values after a move or resize (x, y, and w and h or fontSize). */
  onChange(id: string, patch: Patch): void;
  onEditText(id: string): void;
  /** A prop was dragged off the canvas and dropped on a row of the group panel (an element with `data-node-id`). */
  onDropOnNode?(id: string, nodeId: string): void;
  /** Focus goes back to the diagram so the arrow keys and Delete reach it. */
  onGrab(): void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A prop's drawn box in diagram units: the real bounding box of its text, or the image's own rectangle. */
function boxOf(p: Prop, g: SVGGElement | null): Box {
  if (p.kind !== "text") return { x: p.x, y: p.y, w: p.w, h: p.h };
  try {
    const b = (g?.querySelector("text") as SVGGraphicsElement | null)?.getBBox();
    if (b && b.width > 0) return { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch {
    /* not laid out yet */
  }
  return { x: p.x, y: p.y, w: p.w ?? p.fontSize * 0.6 * p.text.length, h: p.fontSize * 1.25 };
}

const rect = (parent: Element, b: Box, attrs: Record<string, string>) => {
  const r = document.createElementNS(NS, "rect");
  r.setAttribute("x", String(b.x));
  r.setAttribute("y", String(b.y));
  r.setAttribute("width", String(b.w));
  r.setAttribute("height", String(b.h));
  for (const [k, v] of Object.entries(attrs)) r.setAttribute(k, v);
  parent.append(r);
  return r;
};

/**
 * The editing layer for props, drawn above them: a hit box on each prop (press and drag to move, with snapping to the diagram's edges
 * and centre lines), and on the selected one a frame with four corner handles (drag to resize in proportion; a text box changes its width instead, and Shift scales the font). While a drag is going
 * the prop and its frame are moved in the DOM only; the values are committed once, on release, so the diagram is not rebuilt
 * mid-drag. Positions are diagram units, so everything follows zoom. Returns the cleanup.
 */
const DOUBLE_MS = 450;
let lastPress = { id: "", at: 0 };

export function drawPropEditor(svg: SVGSVGElement, hooks: EditorHooks): () => void {
  const layer = document.createElementNS(NS, "g");
  layer.setAttribute("data-dp-prop-edit", "");
  const ctm = svg.getScreenCTM();
  if (!ctm || ctm.a === 0) return () => layer.remove();
  const unit = 1 / ctm.a; // diagram units per screen pixel
  const vb = svg.viewBox.baseVal;
  const bounds: Bounds = { left: vb.x, top: vb.y, right: vb.x + vb.width, bottom: vb.y + vb.height };
  const live = new Map<string, SVGGElement>();
  svg.querySelectorAll<SVGGElement>("[data-dp-props] [data-prop-id]").forEach((g) => live.set(g.getAttribute("data-prop-id")!, g));
  let cancelDrag: (() => void) | null = null;

  const toUnits = (ev: MouseEvent) => ({ x: ev.clientX * unit, y: ev.clientY * unit });
  const guides = (gx?: number, gy?: number) => {
    layer.querySelectorAll("[data-guide]").forEach((e) => e.remove());
    for (const [x1, y1, x2, y2] of [gx !== undefined ? [gx, bounds.top, gx, bounds.bottom] : null, gy !== undefined ? [bounds.left, gy, bounds.right, gy] : null].filter((l): l is number[] => !!l)) {
      const l = document.createElementNS(NS, "line");
      for (const [k, v] of [["x1", x1], ["y1", y1], ["x2", x2], ["y2", y2]] as const) l.setAttribute(k, String(v));
      l.setAttribute("stroke", "#db2777");
      l.setAttribute("stroke-width", String(unit));
      l.setAttribute("stroke-dasharray", `${4 * unit} ${3 * unit}`);
      l.setAttribute("data-guide", "");
      l.setAttribute("pointer-events", "none");
      layer.append(l);
    }
  };

  for (const p of hooks.props) {
    const g = live.get(p.id) ?? null;
    const b = boxOf(p, g);
    const selected = p.id === hooks.selectedId;
    if (hooks.highlight?.has(p.id)) rect(layer, { x: b.x - 4 * unit, y: b.y - 4 * unit, w: b.w + 8 * unit, h: b.h + 8 * unit }, { fill: "#7c3aed", "fill-opacity": "0.08", stroke: VIOLET, "stroke-width": String(2 * unit), "stroke-dasharray": `${6 * unit} ${4 * unit}`, rx: String(6 * unit), "pointer-events": "none", "data-prop-group-mark": p.id });
    const num = hooks.numbers?.get(p.id);
    if (num) {
      // a violet rounded square, where an element's badge is a circle in its group's colour
      const w = Math.max(18 * unit, (num.length * 6.4 + 8) * unit), h = 16 * unit;
      const bg = rect(layer, { x: b.x - 2 * unit, y: b.y - h - 4 * unit, w, h }, { fill: VIOLET, stroke: "#fff", "stroke-width": String(1.5 * unit), rx: String(3 * unit), "pointer-events": "none", "data-prop-badge": p.id });
      void bg;
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", String(b.x - 2 * unit + w / 2)); t.setAttribute("y", String(b.y - h / 2 - 4 * unit));
      t.setAttribute("text-anchor", "middle"); t.setAttribute("dominant-baseline", "central"); t.setAttribute("fill", "#fff"); t.setAttribute("font-weight", "700");
      t.setAttribute("font-size", String(10.5 * unit)); t.setAttribute("font-family", "system-ui, sans-serif"); t.setAttribute("pointer-events", "none"); t.setAttribute("data-prop-badge-text", p.id);
      t.textContent = num;
      layer.append(t);
    }
    const hit = rect(layer, b, { fill: "transparent", "pointer-events": "all", "data-prop-hit": p.id });
    (hit as SVGElement).style.cursor = "move";
    const frame = selected
      ? rect(layer, { x: b.x - 2 * unit, y: b.y - 2 * unit, w: b.w + 4 * unit, h: b.h + 4 * unit }, { fill: "none", stroke: ACCENT, "stroke-width": String(1.5 * unit), "stroke-dasharray": `${5 * unit} ${3 * unit}`, "pointer-events": "none", "data-prop-frame": p.id })
      : null;

    // ---- move ----
    hit.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      ev.preventDefault();
      // A second press on the same text soon after the first opens its text for editing. The browser's own dblclick cannot be relied on: the
      // first click selects the prop, which redraws this layer and replaces the element the second click lands on.
      if (p.kind === "text" && lastPress.id === p.id && ev.timeStamp - lastPress.at < DOUBLE_MS) {
        lastPress = { id: "", at: 0 };
        hooks.onEditText(p.id);
        return;
      }
      lastPress = { id: "", at: 0 }; // only a click that did not move starts a double (set on release below)
      hooks.onGrab();
      // Selecting redraws this layer, which would end the drag: it is done on release instead.
      const start = toUnits(ev);
      let moved = false, dx = 0, dy = 0;
      // dragged out of the canvas and over a group row: dropping there moves the prop into that group instead of moving it on the canvas
      let dropTarget: Element | null = null;
      const setDrop = (t: Element | null) => {
        if (t === dropTarget) return;
        dropTarget?.removeAttribute("data-drop-target");
        dropTarget = t;
        dropTarget?.setAttribute("data-drop-target", "");
        document.body.classList.toggle("dragging-elements", !!t);
      };
      const move = (m: MouseEvent) => {
        const sr = svg.getBoundingClientRect();
        const outside = m.clientX < sr.left || m.clientX > sr.right || m.clientY < sr.top || m.clientY > sr.bottom;
        setDrop(outside && hooks.onDropOnNode ? document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-node-id]") ?? null : null);
        const now = toUnits(m);
        if (!moved && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 3) return;
        moved = true;
        const free = { x: b.x + now.x - start.x, y: b.y + now.y - start.y, w: b.w, h: b.h };
        const snapped = m.altKey ? { x: free.x, y: free.y, guideX: undefined, guideY: undefined } : snapFrame(free, bounds, SNAP_PX * unit); // Alt turns snapping off
        dx = snapped.x - b.x;
        dy = snapped.y - b.y;
        for (const el of [g, hit, frame]) el?.setAttribute("transform", `translate(${dx} ${dy})`);
        guides(snapped.guideX, snapped.guideY);
      };
      const up = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        cancelDrag = null;
        guides();
        const to = dropTarget?.getAttribute("data-node-id");
        setDrop(null);
        if (to && moved) return void hooks.onDropOnNode?.(p.id, to);
        hooks.onSelect(p.id);
        if (!moved) lastPress = { id: p.id, at: performance.now() };
        if (moved) hooks.onChange(p.id, { x: round(p.x + dx), y: round(p.y + dy) });
      };
      cancelDrag = up;
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    });
    hit.addEventListener("click", (ev) => ev.stopPropagation());
    hit.addEventListener("dblclick", (ev) => {
      ev.stopPropagation();
      if (p.kind === "text") hooks.onEditText(p.id);
    });

    // ---- resize, from the corners ----
    if (!selected) continue;
    const corners = [
      { name: "nw", x: b.x, y: b.y, ax: b.x + b.w, ay: b.y + b.h, sx: -1, sy: -1 },
      { name: "ne", x: b.x + b.w, y: b.y, ax: b.x, ay: b.y + b.h, sx: 1, sy: -1 },
      { name: "sw", x: b.x, y: b.y + b.h, ax: b.x + b.w, ay: b.y, sx: -1, sy: 1 },
      { name: "se", x: b.x + b.w, y: b.y + b.h, ax: b.x, ay: b.y, sx: 1, sy: 1 },
    ];
    for (const c of corners) {
      const size = HANDLE_PX * unit;
      const h = rect(layer, { x: c.x - size / 2, y: c.y - size / 2, w: size, h: size }, { fill: "#fff", stroke: ACCENT, "stroke-width": String(1.5 * unit), "pointer-events": "all", "data-prop-handle": `${p.id}:${c.name}` });
      (h as SVGElement).style.cursor = `${c.name}-resize`;
      h.addEventListener("mousedown", (ev) => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        ev.preventDefault();
        hooks.onGrab();
        const start = toUnits(ev);
        if (p.kind === "text" && !ev.shiftKey) {
          // A text box is resized by its width: the words keep their size and wrap to the new width, like a text box in a slide editor.
          // (Holding Shift scales the font with the box instead.) The height follows the text.
          const w0 = p.w ?? b.w;
          const left = c.sx < 0;
          let width = w0;
          const move = (m: MouseEvent) => {
            width = Math.max(MIN_PX * 2 * unit, w0 + (toUnits(m).x - start.x) * c.sx);
            const x = left ? b.x + (w0 - width) : b.x;
            hit.setAttribute("x", String(x)); hit.setAttribute("width", String(b.w + (width - w0)));
            frame?.setAttribute("x", String(x - 2 * unit)); frame?.setAttribute("width", String(b.w + (width - w0) + 4 * unit));
            h.setAttribute("x", String((left ? x : x + b.w + (width - w0)) - size / 2));
          };
          const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            cancelDrag = null;
            if (Math.abs(width - w0) < 0.5) return;
            hooks.onChange(p.id, { w: round(width), x: round(left ? p.x + (w0 - width) : p.x) });
          };
          cancelDrag = up;
          window.addEventListener("mousemove", move);
          window.addEventListener("mouseup", up);
          return;
        }
        let scale = 1;
        const move = (m: MouseEvent) => {
          const now = toUnits(m);
          // the corner is dragged along the box's diagonal: the distance it has moved outward decides the scale
          const grow = Math.max((now.x - start.x) * c.sx / b.w, (now.y - start.y) * c.sy / b.h);
          scale = Math.max((MIN_PX * unit) / Math.min(b.w, b.h), 1 + grow);
          const t = `translate(${c.ax} ${c.ay}) scale(${scale}) translate(${-c.ax} ${-c.ay})`;
          for (const el of [g, hit, frame, h]) el?.setAttribute("transform", t);
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
          cancelDrag = null;
          if (scale === 1) return;
          const nb: Box = { x: c.ax + (b.x - c.ax) * scale, y: c.ay + (b.y - c.ay) * scale, w: b.w * scale, h: b.h * scale };
          if (p.kind !== "text") hooks.onChange(p.id, { x: round(nb.x), y: round(nb.y), w: round(nb.w), h: round(nb.h) });
          else hooks.onChange(p.id, { x: round(nb.x - (b.x - p.x) * scale), y: round(nb.y - (b.y - p.y) * scale), fontSize: Math.min(500, Math.max(4, round(p.fontSize * scale))), ...(p.w ? { w: round(p.w * scale) } : {}) });
        };
        cancelDrag = up;
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
      });
      h.addEventListener("click", (ev) => ev.stopPropagation());
    }
  }

  svg.append(layer);
  return () => {
    cancelDrag?.(); // a re-render while a drag is going ends it where it is
    layer.remove();
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
