import { useEffect, useRef, useState } from "react";
import type { FlowStyle } from "../sync/channel";

interface Props {
  title: string;
  /** Where the click happened, in viewport pixels. */
  at: { x: number; y: number };
  highlighted: boolean;
  /** Arrows can be animated. */
  isArrow: boolean;
  /** How the arrow is animated now, if it is. */
  flow: FlowStyle | null;
  onFlow(style: FlowStyle | null): void;
  /** How many elements are highlighted in all. */
  count: number;
  onToggle(): void;
  onClearAll(): void;
  onClose(): void;
}

/** The small menu that opens when the presenter clicks an element in the audience view: highlight or un-highlight it. */
export function ElementMenu({ title, at, highlighted, isArrow, flow, onFlow, count, onToggle, onClearAll, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(false); // the Animate submenu
  useEffect(() => {
    box.current?.querySelector("button")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("mousedown", away);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={box} className="badge-menu" role="menu" aria-label={`Actions for ${title}`} style={{ left: at.x, top: at.y }}>
      <div className="badge-menu-title">{title}</div>
      {choosing ? (
        <>
          <button role="menuitem" onClick={() => (onFlow("dots"), onClose())} title="Dots flow along the arrow toward its head">Dots{flow === "dots" ? " ✓" : ""}</button>
          <button role="menuitem" onClick={() => (onFlow("dashed"), onClose())} title="The arrow becomes dashes that run toward its head">Dashed{flow === "dashed" ? " ✓" : ""}</button>
          <button role="menuitem" onClick={() => setChoosing(false)}>← Back</button>
        </>
      ) : (
        <>
          <button role="menuitem" onClick={() => (onToggle(), onClose())}>{highlighted ? "Remove highlight" : "Highlight"}</button>
          {isArrow && <button role="menuitem" aria-haspopup="menu" onClick={() => setChoosing(true)}>Animate ▸</button>}
          {isArrow && flow && <button role="menuitem" onClick={() => (onFlow(null), onClose())}>Stop animation</button>}
        </>
      )}
      {!choosing && count > (highlighted ? 1 : 0) && <button role="menuitem" onClick={() => (onClearAll(), onClose())}>Remove all highlights</button>}
    </div>
  );
}
