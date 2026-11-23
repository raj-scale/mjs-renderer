import { useRef, useState } from "react";

const KEY = "dp.editorHeight";
export const MIN_EDITOR = 140;
const MIN_DIAGRAM = 160;

export const clampEditorHeight = (h: number, available: number) =>
  Math.round(Math.max(MIN_EDITOR, Math.min(h, Math.max(MIN_EDITOR, available - MIN_DIAGRAM))));

function load(): number | null {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Height of the group editor under the diagram, set by dragging a splitter between them. `null` means the default
 * (from CSS). The choice is remembered per browser; storage may be unavailable, so it is only a convenience.
 */
export function useEditorHeight() {
  const [height, setHeight] = useState<number | null>(load);
  const set = (h: number | null) => {
    setHeight(h);
    try {
      if (h === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, String(h));
    } catch {
      /* not remembered */
    }
  };
  return [height, set] as const;
}

/** A draggable (and keyboard-operable) horizontal divider. Dragging up makes the editor taller. */
export function EditorSplitter({ height, onChange }: { height: number | null; onChange: (h: number | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const available = () => (ref.current?.parentElement?.clientHeight ?? 800);
  const current = () => height ?? (ref.current?.nextElementSibling as HTMLElement | null)?.offsetHeight ?? 340;

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    ref.current!.setPointerCapture(e.pointerId);
    const startY = e.clientY, startH = current();
    setDragging(true);
    const move = (ev: PointerEvent) => onChange(clampEditorHeight(startH + (startY - ev.clientY), available()));
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 80 : 20;
    if (e.key === "ArrowUp") onChange(clampEditorHeight(current() + step, available()));
    else if (e.key === "ArrowDown") onChange(clampEditorHeight(current() - step, available()));
    else if (e.key === "Home" || e.key === "Escape") onChange(null);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={ref}
      className={`splitter${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the group editor"
      aria-valuenow={height ?? 0}
      aria-valuemin={MIN_EDITOR}
      aria-valuemax={2000}
      tabIndex={0}
      title="Drag to resize the editor (double-click or Home to reset)"
      data-testid="editor-splitter"
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(null)}
    />
  );
}
