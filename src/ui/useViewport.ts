import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  RESET_ANIMATION_MS, ZOOM_ANIMATION_MS, ZOOM_STEP, centeredScroll, clampZoom, easeInOutCubic, glideDuration, scrollAfterCenteredZoom, zoomFromWheel,
} from "../model/view";

/** Padding around the diagram on the canvas, which does not scale with zoom. Matches `.present .canvas` in app.css. */
const PAD = 24;

/** The page's own diagram (not the thumbnail of the previous page, which is also a `.static-diagram` in the window). */
const svgOf = () => document.querySelector<SVGSVGElement>(".present .canvas .static-diagram svg");
/** The diagram's size in pixels at a given zoom. The SVG is drawn at its natural size times the zoom. */
const sizeAt = (svg: SVGSVGElement, zoom: number) => ({ w: svg.viewBox.baseVal.width * zoom, h: svg.viewBox.baseVal.height * zoom });
/** Where the page must be scrolled to show the diagram's middle in the middle of the window. */
const centerAt = (svg: SVGSVGElement, zoom: number) => {
  const { w, h } = sizeAt(svg, zoom);
  return { x: centeredScroll(w, window.innerWidth, PAD), y: centeredScroll(h, window.innerHeight, PAD) };
};
/** Scroll position that keeps the content under a viewport point fixed as the zoom changes. */
const anchoredScroll = (svg: SVGSVGElement, from: { x: number; y: number; zoom: number }, to: number, p: { px: number; py: number }) => {
  const a = sizeAt(svg, from.zoom), b = sizeAt(svg, to);
  return {
    x: scrollAfterCenteredZoom(from.x, p.px, a.w, b.w, window.innerWidth, PAD),
    y: scrollAfterCenteredZoom(from.y, p.py, a.h, b.h, window.innerHeight, PAD),
  };
};

/** How far one wheel step in moves the point under the pointer toward the window centre (0 to 1). */
const WHEEL_CENTER_PULL = 0.3;

const prefersReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The audience window's view: zoom, drag-to-pan, and animated movement.
 *
 * Programmatic movement (following the newest group, zoom steps, reset) runs as one eased animation,
 * because the browser's own smooth scroll covers a few hundred pixels in about 100 ms, which reads as a snap.
 * Anything the user does (dragging, the wheel, a key, a new step) stops a running animation where it is.
 * Wheel and pinch zoom stay immediate because they follow the gesture.
 */
export function useViewport(canPan: (e: PointerEvent) => boolean = () => true, homeZoom: () => number = () => 1) {
  const canPanRef = useRef(canPan);
  canPanRef.current = canPan;
  const homeRef = useRef(homeZoom);
  homeRef.current = homeZoom; // the zoom "reset" goes back to: the saved one, or 100%
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const zoomRef = useRef(1); // the zoom on screen right now, which differs from `zoom` state while animating
  const goal = useRef<number | null>(null); // where a running zoom animation is heading
  const raf = useRef<number | null>(null);
  const pendingScroll = useRef<{ x: number; y: number } | null>(null);
  /** Where the content under a zoom point should end up on screen, as fractions of the diagram and a window position, checked once the new size is laid out. */
  const pendingAnchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  if (raf.current === null) zoomRef.current = zoom;

  /** Stops a running animation where it is and makes React agree with what is on screen. */
  const stop = () => {
    if (raf.current === null) return;
    cancelAnimationFrame(raf.current);
    raf.current = null;
    goal.current = null;
    setZoom(zoomRef.current);
  };

  /** Moves (and optionally zooms) with easing. With `anchor`, the content under that viewport point stays put while zooming. */
  const animate = (to: { x?: number; y?: number; zoom?: number }, ms: number, anchor?: { px: number; py: number }) => {
    stop();
    const svg = svgOf();
    const from = { x: window.scrollX, y: window.scrollY, zoom: zoomRef.current };
    const toZoom = clampZoom(to.zoom ?? from.zoom);
    const toX = to.x ?? from.x, toY = to.y ?? from.y;
    if (toZoom === from.zoom && Math.abs(toX - from.x) < 1 && Math.abs(toY - from.y) < 1 && !anchor) return;

    if (!svg || ms <= 0 || prefersReducedMotion()) {
      if (toZoom !== from.zoom) {
        pendingScroll.current = anchor && svg ? anchoredScroll(svg, from, toZoom, anchor) : { x: toX, y: toY };
        zoomRef.current = toZoom;
        setZoom(toZoom);
      } else window.scrollTo({ left: toX, top: toY, behavior: "instant" });
      return;
    }

    const natural = svg.viewBox.baseVal.width;
    goal.current = toZoom;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      const e = easeInOutCubic(t);
      const z = from.zoom * Math.pow(toZoom / from.zoom, e); // zoom evenly in log space, so each step feels the same size
      zoomRef.current = z;
      svg.style.width = `${natural * z}px`;
      let x: number, y: number;
      if (anchor) ({ x, y } = anchoredScroll(svg, from, z, anchor));
      else {
        x = from.x + (toX - from.x) * e;
        y = from.y + (toY - from.y) * e;
      }
      window.scrollTo({ left: Math.max(0, x), top: Math.max(0, y), behavior: "instant" });
      if (t < 1) raf.current = requestAnimationFrame(frame);
      else {
        raf.current = null;
        goal.current = null;
        zoomRef.current = toZoom;
        setZoom(toZoom);
      }
    };
    raf.current = requestAnimationFrame(frame);
  };

  /** Zooms immediately, keeping the content under the viewport point (px, py) fixed. */
  const zoomNow = (next: number, px: number, py: number) => {
    stop();
    const old = zoomRef.current;
    const z = clampZoom(next);
    if (z === old) return;
    const svg = svgOf();
    const at = svg ? anchoredScroll(svg, { x: window.scrollX, y: window.scrollY, zoom: old }, z, { px, py }) : null;
    const r = svg?.getBoundingClientRect();
    // Zooming in also draws the point under the pointer toward the middle of the window, so repeated wheel
    // steps end up centred on it. Zooming out keeps the point fixed.
    const f = z > old ? WHEEL_CENTER_PULL : 0;
    pendingScroll.current = at
      ? { x: at.x + (px - window.innerWidth / 2) * f, y: at.y + (py - window.innerHeight / 2) * f }
      : { x: window.scrollX, y: window.scrollY };
    pendingAnchor.current = r && r.width > 0 && r.height > 0
      ? { fx: (px - r.left) / r.width, fy: (py - r.top) / r.height, x: px - (px - window.innerWidth / 2) * f, y: py - (py - window.innerHeight / 2) * f }
      : null;
    zoomRef.current = z;
    setZoom(z);
  };
  // Runs after StaticDiagram has resized the SVG, so the scroll target exists.
  useLayoutEffect(() => {
    const p = pendingScroll.current;
    if (p) window.scrollTo({ left: Math.max(0, p.x), top: Math.max(0, p.y), behavior: "instant" });
    pendingScroll.current = null;
    // The scroll above comes from a model of the canvas layout (padding, centring, the fitted state, a half-scaled page). Measure instead of trusting it:
    // where did the content under the pointer land, and how far is that from where it should be? Scrolling by the difference puts it there (the browser clamps at the ends).
    const a = pendingAnchor.current;
    pendingAnchor.current = null;
    const correct = () => {
      const r = svgOf()?.getBoundingClientRect();
      if (!a || !r || r.width === 0 || r.height === 0) return;
      const dx = r.left + a.fx * r.width - a.x, dy = r.top + a.fy * r.height - a.y;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) window.scrollTo({ left: Math.max(0, window.scrollX + dx), top: Math.max(0, window.scrollY + dy), behavior: "instant" });
    };
    correct();
    if (a) requestAnimationFrame(correct); // once more after the browser has laid the page out
  }, [zoom]);

  const api = useRef({
    command(action: "in" | "out" | "reset") {
      const centre = { px: window.innerWidth / 2, py: window.innerHeight / 2 };
      if (action === "reset") {
        const svg = svgOf();
        const home = clampZoom(homeRef.current());
        const c = svg ? centerAt(svg, home) : { x: 0, y: 0 };
        return animate({ x: c.x, y: c.y, zoom: home }, RESET_ANIMATION_MS);
      }
      const base = goal.current ?? zoomRef.current; // pressing again while animating adds to the goal
      animate({ zoom: action === "in" ? base * ZOOM_STEP : base / ZOOM_STEP }, ZOOM_ANIMATION_MS, centre);
    },
    /**
     * The camera (Phase 58): glides and zooms so `rect` (a viewport box, or null for the whole slide) is in the middle of the window,
     * `mult` times as big as the whole-slide view. A multiple of 1 or less is the wide shot, the same as reset.
     */
    camera(rect: { left: number; top: number; width: number; height: number } | null, mult: number, ms: number, el?: Element | null) {
      const svg = svgOf();
      const home = clampZoom(homeRef.current());
      if (!svg || !rect || mult <= 1) {
        const c = svg ? centerAt(svg, home) : { x: 0, y: 0 };
        return animate({ x: c.x, y: c.y, zoom: home }, ms);
      }
      const z = clampZoom(home * mult);
      const px = rect.left + rect.width / 2, py = rect.top + rect.height / 2;
      const at = anchoredScroll(svg, { x: window.scrollX, y: window.scrollY, zoom: zoomRef.current }, z, { px, py });
      animate({ x: Math.max(0, at.x + px - window.innerWidth / 2), y: Math.max(0, at.y + py - window.innerHeight / 2), zoom: z }, ms);
      // The scroll above comes from a model of the canvas (padding, centring); once the glide ends, measure where the prop really landed and close the gap with a short glide.
      if (el) window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const dx = r.left + r.width / 2 - window.innerWidth / 2, dy = r.top + r.height / 2 - window.innerHeight / 2;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) animate({ x: Math.max(0, window.scrollX + dx), y: Math.max(0, window.scrollY + dy) }, 250);
      }, ms + 60);
    },
    glideTo(x: number, y: number) {
      animate({ x, y }, glideDuration(Math.hypot(x - window.scrollX, y - window.scrollY)));
    },
    /** Zooms at once by a factor around a viewport point, with the same pull toward the centre as the wheel. */
    zoomBy(factor: number, px: number, py: number) {
      zoomNow(zoomRef.current * factor, px, py);
    },
    /** What the window shows: the zoom as drawn, the window size, and the diagram point at the window's middle. */
    measure() {
      const svg = svgOf();
      const r = svg?.getBoundingClientRect();
      if (!svg || !r || r.width === 0 || r.height === 0) return null;
      const w = window.innerWidth, h = window.innerHeight;
      return { zoom: r.width / svg.viewBox.baseVal.width, w, h, cx: (w / 2 - r.left) / r.width, cy: (h / 2 - r.top) / r.height };
    },
    /** The diagram's rectangle in the viewport, or null before it exists. */
    diagramRect() {
      return svgOf()?.getBoundingClientRect() ?? null;
    },
    /** Sets the zoom at once, without animation or keeping a point fixed. Used to start at a saved zoom. */
    setZoomNow(z: number) {
      stop();
      const next = clampZoom(z);
      zoomRef.current = next;
      setZoom(next);
    },
    /** Shows the middle of the diagram in the middle of the window, immediately, at the current zoom. */
    centerNow() {
      stop();
      const svg = svgOf();
      if (!svg) return;
      const c = centerAt(svg, zoomRef.current);
      window.scrollTo({ left: c.x, top: c.y, behavior: "instant" });
    },
    jumpTo(x: number, y: number) {
      stop();
      window.scrollTo({ left: x, top: y, behavior: "instant" });
    },
    stop,
  });
  // These closures come from the first render. That is safe: they only use refs and the stable state setters.

  useEffect(() => {
    let drag: { x: number; y: number; sx: number; sy: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !canPanRef.current(e) || (e.target as Element | null)?.closest?.("[data-no-draw]")) return; // the pen has the mouse unless Alt is held; the on-screen hint is a button, not canvas
      stop();
      drag = { x: e.clientX, y: e.clientY, sx: window.scrollX, sy: window.scrollY };
      setDragging(true);
      e.preventDefault(); // no text or image selection while panning
    };
    const move = (e: PointerEvent) => drag && window.scrollTo(drag.sx - (e.clientX - drag.x), drag.sy - (e.clientY - drag.y));
    const up = () => {
      drag = null;
      setDragging(false);
    };
    const wheel = (e: WheelEvent) => {
      if (e.shiftKey) return stop(); // Shift + wheel keeps the browser's own scrolling
      e.preventDefault(); // the wheel (also with Ctrl/Cmd, and a trackpad pinch) zooms
      zoomNow(zoomFromWheel(zoomRef.current, e.deltaY), e.clientX, e.clientY);
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // leave the browser's own shortcuts alone
      if (e.key === "+" || e.key === "=") api.current.command("in");
      else if (e.key === "-" || e.key === "_") api.current.command("out");
      else if (e.key === "0") api.current.command("reset");
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
    // the handlers only read refs and window state, so they can stay attached
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { zoom, dragging, ...api.current };
}
