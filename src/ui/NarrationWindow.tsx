import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clampBox, parseBox, type Box } from "../model/window";
import { displayName, type Group } from "../model/presentation";

const KEY = "dp-narration-window";
const NUDGE = 10;
const NUDGE_BIG = 50;

const screen = () => ({ w: window.innerWidth, h: window.innerHeight });

interface Props {
  step: number;
  active: Group | undefined;
  /** Hides the window; the control screen then offers a button to show it again. */
  onHide(): void;
}

/**
 * The narration for the current step, in a window the presenter can move. It starts in its place in the side
 * panel (so nothing is left empty), and dragging its title bar lifts it out so it floats anywhere on the
 * screen. It can be resized, remembers where it was, and has a button that puts it back.
 */
export function NarrationWindow({ step, active, onHide }: Props) {
  const el = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box | null>(() => {
    const saved = parseBox(localStorage.getItem(KEY));
    return saved ? clampBox(saved, screen()) : null;
  });
  const boxRef = useRef(box);
  boxRef.current = box;

  // Remember where it is.
  useEffect(() => {
    if (box) localStorage.setItem(KEY, JSON.stringify(box));
    else localStorage.removeItem(KEY);
  }, [box]);

  // Stay on screen when the window is made smaller.
  useEffect(() => {
    const onResize = () => setBox((b) => (b ? clampBox(b, screen()) : b));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Remember a size the presenter dragged it to.
  useLayoutEffect(() => {
    const node = el.current;
    if (!node || !box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const r = node.getBoundingClientRect();
      setBox((b) => (b && (Math.abs(r.width - b.w) > 1 || Math.abs(r.height - b.h) > 1) ? clampBox({ ...b, w: r.width, h: r.height }, screen()) : b));
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [box === null]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Where the window is right now, whether it is at home or floating. */
  const current = (): Box => {
    const r = el.current!.getBoundingClientRect();
    return boxRef.current ?? { x: r.left, y: r.top, w: r.width, h: r.height };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const start = current();
    const from = { x: e.clientX, y: e.clientY };
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    let moved = false;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 3) return; // a click is not a drag
      moved = true;
      setBox(clampBox({ ...start, x: start.x + dx, y: start.y + dy }, screen()));
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
    e.preventDefault();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation(); // the arrow keys step the presentation elsewhere; here they move the window
    const n = e.shiftKey ? NUDGE_BIG : NUDGE;
    const b = current();
    setBox(clampBox({ ...b, x: b.x + d[0] * n, y: b.y + d[1] * n }, screen()));
  };

  const floating = box !== null;
  return (
    <section
      ref={el}
      className={`narration-window${floating ? " floating" : ""}`}
      role="group"
      aria-label="Narration"
      style={floating ? { left: box.x, top: box.y, width: box.w, height: box.h } : undefined}
      data-floating={floating ? "true" : "false"}
    >
      <div className="nw-bar">
        <button className="nw-hide" aria-label="Hide the narration window" title="Hide the narration (show it again from the side panel)" onClick={onHide}>
          ×
        </button>
        <button
          className="nw-handle"
          aria-label="Move the narration window: drag it, or use the arrow keys (Shift for bigger steps)"
          title="Drag to move. Arrow keys also move it."
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
        >
          <span aria-hidden="true">⠿</span> Narration
        </button>
        {floating && (
          <button className="nw-dock" aria-label="Put the narration window back in the side panel" title="Put it back in the side panel" onClick={() => setBox(null)}>
            ⤺
          </button>
        )}
      </div>
      <div className="narration" data-testid="narration" data-step={step} aria-live="polite">
        {/* keyed by step so the text fades in each time a group appears */}
        <div key={step} className="narration-body">
          <h2>{active ? (active.name.trim() ? `Step ${step}: ${displayName(active, step - 1)}` : `Step ${step}`) : step === 0 ? "Not started" : ""}</h2>
          {active ? (
            active.notes.trim() ? <p className="notes-text">{active.notes}</p> : <p className="hint">No narration for this step.</p>
          ) : (
            <p className="hint">Press Next (or →, Space) to reveal the first group.</p>
          )}
        </div>
      </div>
    </section>
  );
}
