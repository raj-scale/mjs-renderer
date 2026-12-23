import { useEffect, useRef, useState, type CSSProperties } from "react";
import { fontOf } from "./propLayer";
import { isPinned, type Pin, type Prop } from "../model/effects";

interface Props {
  props: readonly Prop[] | undefined;
  /** Image prop asset name to a URL the browser can show. */
  urls: Readonly<Record<string, string>>;
  /** True when the container is the whole window (the presentation window): the layer is fixed to it. Otherwise it sticks to the top-left of the scrolling parent. */
  fixed?: boolean;
  /** Opacity (and its transition) while the page changes. */
  opacity?: { opacity: number; transition?: string };
}

/**
 * The pinned props (Phase 39): text and images in a corner of the window, sized by the window's width, not moved by pan or zoom,
 * on screen at every step. Measured in code (not CSS container units) so the same math serves the audience view on the control
 * screen and the presentation window.
 */
export function PinnedProps({ props, urls, fixed = false, opacity }: Props) {
  const pinned = (props ?? []).filter(isPinned);
  const layer = useRef<HTMLDivElement>(null);
  // The window in the page's own CSS px: when the page is half-scaled (`html { zoom }`, side by side with the control screen) it is laid out larger than the window.
  const pageSize = () => { const k = parseFloat(document.documentElement.style.zoom) || 1; return { w: window.innerWidth / k, h: window.innerHeight / k }; };
  const [box, setBox] = useState<{ w: number; h: number }>(fixed ? pageSize() : { w: 0, h: 0 });

  useEffect(() => {
    if (fixed) {
      const on = () => setBox(pageSize());
      on();
      window.addEventListener("resize", on);
      const later = requestAnimationFrame(on); // the zoom is set by a resize handler of its own; read it once that has run
      return () => { window.removeEventListener("resize", on); cancelAnimationFrame(later); };
    }
    const parent = layer.current?.parentElement;
    if (!parent) return;
    const measure = () => setBox({ w: parent.clientWidth, h: parent.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [fixed, pinned.length]);

  if (pinned.length === 0) return null;
  const frame: CSSProperties = fixed
    ? { position: "fixed", inset: 0, pointerEvents: "none", zIndex: 20 }
    : { position: "sticky", top: 0, left: 0, width: box.w, height: box.h, marginBottom: -box.h, pointerEvents: "none", zIndex: 20 };
  return (
    <div ref={layer} className="pinned-props" data-testid="pinned-props" style={{ ...frame, ...opacity }}>
      {box.w > 0 && pinned.map((p) => <PinnedItem key={p.id} prop={p as Prop & { pin: Pin }} urls={urls} unit={box.w / 100} />)}
    </div>
  );
}

function PinnedItem({ prop, urls, unit }: { prop: Prop & { pin: Pin }; urls: Readonly<Record<string, string>>; unit: number }) {
  const { corner, inset, size, dx = 0, dy = 0 } = prop.pin;
  const at: CSSProperties = { position: "absolute", [corner[0] === "t" ? "top" : "bottom"]: (inset + dy) * unit, [corner[1] === "l" ? "left" : "right"]: (inset + dx) * unit };
  if (prop.kind === "image") {
    const w = size * unit;
    const url = urls[prop.asset];
    return <div data-pinned-id={prop.id} style={{ ...at, width: w, height: w * (prop.h / prop.w) }}>{url && <img src={url} alt={prop.alt} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />}</div>;
  }
  if (prop.kind !== "text") return null;
  return (
    <div data-pinned-id={prop.id} style={{ ...at, fontSize: size * unit, fontWeight: prop.bold ? 700 : 400, color: prop.color, whiteSpace: "pre", lineHeight: 1.25, fontFamily: fontOf(prop), textAlign: corner[1] === "r" ? "right" : "left" }}>
      {prop.text}
    </div>
  );
}
