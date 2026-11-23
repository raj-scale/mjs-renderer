import { useEffect, useRef, type ReactNode } from "react";

/** The "blow up" icon: four arrows pointing outwards. */
export function ExpandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

/**
 * A large overlay for the full diagram. The children stay mounted while it is closed (just hidden), so
 * whatever they compute, such as the element index used by the pre-flight check, keeps working.
 * Escape, the close button, or a click outside closes it.
 */
export function FullDiagramOverlay({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeRef.current();
      if (e.key !== "Tab") return;
      const items = [...box.current!.querySelectorAll<HTMLElement>('button, [tabindex]:not([tabindex="-1"])')];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="overlay-bg" hidden={!open} onClick={() => closeRef.current()} data-testid="full-overlay">
      <div ref={box} className="overlay" role="dialog" aria-modal="true" aria-label="Full diagram" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="overlay-head">
          <h2>Full diagram</h2>
          <button onClick={() => closeRef.current()} aria-label="Close full diagram">Close ✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
