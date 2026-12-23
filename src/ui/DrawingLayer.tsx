import { useEffect, useRef, useState } from "react";
import { addPoint, eraseAt, parseStrokes, pathD, type PenSettings, type Point, type Stroke } from "../model/drawing";

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Reads the viewBox of a rendered Mermaid SVG, in the diagram's own units. */
export function viewBoxOf(svg: string): ViewBox {
  const m = /viewBox="\s*(-?[\d.]+)[ ,]+(-?[\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)\s*"/.exec(svg);
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : { x: 0, y: 0, w: 1, h: 1 };
}

const ERASER_MIN_PX = 14;
const MIN_POINT_GAP_PX = 1.5;

interface Props {
  box: ViewBox;
  pen: PenSettings;
  /** Drawings are kept per key (presentation and layout) in sessionStorage, so a reload keeps them. */
  storageKey: string;
  /** Changes whenever "clear all" is pressed. */
  clearToken: number;
  /** The depth view (Phase 46.2): read the pointer through the camera instead of the flat diagram. */
  project?(e: PointerEvent): { p: Point; scale: number } | null;
  /** The depth view draws the strokes itself; they are handed over whenever they change. */
  sink?(strokes: readonly Stroke[], live: Stroke | null): void;
}

/**
 * Hand drawing on top of the diagram. Strokes are stored in the diagram's units and drawn in an SVG with the
 * diagram's viewBox, so they pan and zoom with it. Pointer events come from the window because the diagram
 * view already owns them; this layer only acts while the pen or eraser is chosen (and Alt is not held, which pans).
 */
export function DrawingLayer({ box, pen, storageKey, clearToken, project, sink }: Props) {
  const [strokes, setStrokes] = useState<Stroke[]>(() => parseStrokes(sessionStorage.getItem(storageKey)));
  const [live, setLive] = useState<Stroke | null>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const penRef = useRef(pen);
  penRef.current = pen;
  // Read through a ref so the pointer listeners are registered once. A fresh `box` object on every parent render
  // used to re-register them, which threw away a stroke that was being drawn.
  const boxRef = useRef(box);
  boxRef.current = box;
  const idCounter = useRef(0);
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => {
    sink?.(strokes, live);
  }, [strokes, live, sink]);

  // A different presentation or layout has its own drawings.
  const loadedKey = useRef(storageKey);
  useEffect(() => {
    if (loadedKey.current === storageKey) return;
    loadedKey.current = storageKey;
    setStrokes(parseStrokes(sessionStorage.getItem(storageKey)));
  }, [storageKey]);

  // Keep a copy for reloads.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(loadedKey.current, JSON.stringify(strokes));
      } catch {
        /* storage full or unavailable: drawings simply will not survive a reload */
      }
    }, 150);
    return () => clearTimeout(t);
  }, [strokes]);

  const firstClear = useRef(true);
  useEffect(() => {
    if (firstClear.current) {
      firstClear.current = false;
      return;
    }
    setStrokes([]);
    setLive(null);
  }, [clearToken]);

  useEffect(() => {
    let drawing: Stroke | null = null;
    let erasing = false;

    /** Page pointer position in the diagram's units, plus how many screen pixels one unit covers. */
    const toDiagram = (e: PointerEvent) => {
      if (projectRef.current) return projectRef.current(e);
      const box = boxRef.current;
      const svg = document.querySelector<SVGSVGElement>(".canvas .static-diagram svg");
      if (!svg) return null;
      const r = svg.getBoundingClientRect();
      const scale = r.width / box.w;
      if (!(scale > 0)) return null;
      return { p: [box.x + (e.clientX - r.left) / scale, box.y + (e.clientY - r.top) / scale] as Point, scale };
    };
    const active = (e: PointerEvent) =>
      penRef.current.tool !== "hand" && !e.altKey && e.button === 0 && !(e.target as Element | null)?.closest?.("[data-no-draw]");
    const eraseAtEvent = (e: PointerEvent) => {
      const at = toDiagram(e);
      if (!at) return;
      const radius = Math.max(ERASER_MIN_PX, penRef.current.width * 1.5) / at.scale;
      setStrokes((s) => eraseAt(s, at.p, radius));
    };

    const down = (e: PointerEvent) => {
      if (!active(e)) return;
      const at = toDiagram(e);
      if (!at) return;
      e.preventDefault();
      if (penRef.current.tool === "eraser") {
        erasing = true;
        eraseAtEvent(e);
        return;
      }
      drawing = { id: `s${Date.now().toString(36)}${idCounter.current++}`, color: penRef.current.color, width: penRef.current.width / at.scale, points: [at.p] };
      setLive(drawing);
    };
    const move = (e: PointerEvent) => {
      if (erasing) return eraseAtEvent(e);
      if (!drawing) return;
      const at = toDiagram(e);
      if (!at) return;
      const points = addPoint(drawing.points, at.p, MIN_POINT_GAP_PX / at.scale);
      if (points === drawing.points) return;
      drawing = { ...drawing, points };
      setLive(drawing);
    };
    const up = () => {
      if (drawing) {
        const done = drawing;
        setStrokes((s) => [...s, done]);
      }
      drawing = null;
      erasing = false;
      setLive(null);
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const all = live ? [...strokes, live] : strokes;
  return (
    <svg className="drawing" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} aria-hidden="true" data-testid="drawing" data-strokes={strokes.length}>
      {all.map((s) => (
        <path key={s.id} d={pathD(s.points)} stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      ))}
    </svg>
  );
}
