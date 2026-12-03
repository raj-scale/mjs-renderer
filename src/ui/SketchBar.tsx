import { useEffect } from "react";
import { PEN_COLORS } from "../model/drawing";
import { useSetup } from "./useSetup";

/**
 * The tools shown over the canvas while the author draws (Phase 32): pen colour and width, Undo, Clear, Done and Discard. Enter or
 * Escape is Done, Ctrl/Cmd+Z is Undo. The strokes are drawn by `sketchLayer`; this bar only changes the state in the store.
 */
export function SketchBar() {
  const s = useSetup();
  const sk = s.sketch;
  const active = !!sk;
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && (e.target as HTMLInputElement).type !== "range" && (e.target as HTMLInputElement).type !== "color";
      if (typing) return;
      if ((e.key === "z" || e.key === "Z") && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        e.preventDefault();
        useSetup.getState().undoSketch();
      } else if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        useSetup.getState().finishSketch();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active]);
  if (!sk) return null;
  return (
    <div className="sketch-bar" role="toolbar" aria-label="Drawing tools" data-testid="sketch-bar">
      <strong>{sk.appendTo ? "Adding strokes" : "Drawing"}</strong>
      <span className="hint" aria-live="polite" data-testid="sketch-count">{sk.strokes.length === 0 ? "Press and drag on the diagram" : `${sk.strokes.length} stroke${sk.strokes.length > 1 ? "s" : ""}`}</span>
      <span className="sketch-colors" role="group" aria-label="Pen colour">
        {PEN_COLORS.map((c) => (
          <button key={c} className={`swatch${sk.color === c ? " on" : ""}`} style={{ background: c }} aria-label={`Pen colour ${c}`} aria-pressed={sk.color === c} onClick={() => s.setSketchPen({ color: c })} />
        ))}
        <input type="color" value={sk.color} aria-label="Custom pen colour" onChange={(e) => s.setSketchPen({ color: e.target.value })} />
      </span>
      <label className="sketch-width">
        width
        <input type="range" min={1} max={20} step={1} value={sk.width} aria-label="Pen width" data-testid="sketch-width" onChange={(e) => s.setSketchPen({ width: Number(e.target.value) })} />
        <span aria-hidden="true">{sk.width}</span>
      </label>
      <button disabled={sk.strokes.length === 0} onClick={s.undoSketch} data-testid="sketch-undo" title="Remove the last stroke (Ctrl/Cmd+Z)">Undo</button>
      <button disabled={sk.strokes.length === 0} onClick={s.clearSketch} data-testid="sketch-clear">Clear</button>
      <button className="primary" onClick={s.finishSketch} data-testid="sketch-done" title="Keep the drawing (Enter or Escape)">Done</button>
      <button onClick={s.cancelSketch} data-testid="sketch-discard">Discard</button>
    </div>
  );
}
