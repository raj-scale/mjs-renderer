import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { visibleKeys } from "../model/reveal";
import { withoutHidden } from "../model/effects";
import { viewBoxOfText } from "../diagram/extent";
import { sourceKind } from "../model/presentation";
import type { ThumbCorner } from "../model/presentation";
import type { Layout } from "../diagram/direction";
import type { Effective } from "./useFlow";
import { StaticDiagram } from "./StaticDiagram";
import { groupColorMap } from "../model/style/groupColors";
import { useEffectView } from "./useEffectView";
import { useRendered } from "./useRendered";
import { useSlideThemeFor } from "./SlideThemes";

const MARGIN = 16;
const NO_FIRED: string[] = [];
const NO_REPLAY = { n: 0, kind: "skip" as const };

interface Props {
  /** The previous page as it was left: its presentation, images and step. */
  eff: Effective;
  layout: Layout;
  corner: ThumbCorner;
  /** Width as a fraction of the window. */
  size: number;
  /** Brought up large over the page. */
  open: boolean;
  /** Click on the thumbnail (open it, or close it when it is open). Absent means it is only shown. */
  onToggle?(): void;
  /** Click-triggered effects fired on the previous page's last step. */
  fired?: readonly string[];
  /** Shown in a panel instead of over the window: fills its container. */
  inline?: boolean;
  /** Drawn inside a box of this size (the audience view on the control screen) instead of over the window, with the same proportions. */
  within?: { w: number; h: number };
}

/**
 * The page that was on screen before a page that has the thumbnail effect (Phase 42): the diagram at the step where it was left,
 * read-only, shrunk into a corner of the window. Clicking it brings it up large over the page, and clicking again puts it back.
 * It is drawn once per page, like any diagram, and sized by CSS width only: the diagram scales to its container.
 */
export function StageThumb({ eff, layout, corner, size, open, onToggle, fired, inline = false, within }: Props) {
  const meta = eff.presentation.meta;
  const theme = useSlideThemeFor()(eff.presentation.name);
  const { rendered } = useRendered(eff.presentation.source, 1, layout, sourceKind(meta), meta.props, theme, groupColorMap(meta));
  const fx = useEffectView(meta, eff.step, eff.assets, true, NO_REPLAY, fired ?? NO_FIRED);
  const visible = useMemo(() => withoutHidden(visibleKeys(meta, eff.step, false), fx.hidden), [meta, eff.step, fx.hidden]);
  const [winSize, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const win = within ?? winSize;
  useEffect(() => {
    const on = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // Mermaid draws its svg with preserveAspectRatio="xMinYMin", which pins the picture to the top left of any box wider or taller than it
  // (the flow map's pages are exactly that); an inline preview is centred instead.
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (inline) bodyRef.current?.querySelector("svg")?.setAttribute("preserveAspectRatio", "xMidYMid meet");
  }, [inline, rendered, visible]);
  const box = rendered ? viewBoxOfText(rendered[0].svg) : null;
  const aspect = box && box.h > 0 ? box.w / box.h : 1.6;
  // the width the diagram gets: the chosen share of the window (not taller than 60% of it), or most of the window when brought up
  const width = inline ? undefined : open ? Math.min(win.w * 0.92, win.h * 0.86 * aspect) : Math.min(win.w * size, win.h * 0.6 * aspect);
  const style = inline
    ? undefined
    : open
      ? { width, left: "50%", top: "50%", transform: "translate(-50%, -50%)" }
      : { width, [corner[0] === "t" ? "top" : "bottom"]: MARGIN, [corner[1] === "l" ? "left" : "right"]: MARGIN };
  if (!rendered) return null;
  const body = (
    <div
      ref={bodyRef}
      className={`stage-thumb${open ? " open" : ""}${inline ? " inline" : ""}${within ? " contained" : ""} corner-${corner}`}
      data-testid={inline ? "stage-thumb-preview" : "stage-thumb"}
      data-open={open}
      data-no-draw
      style={{ ...style, ["--k" as string]: String(Math.max(1.2, 1 / Math.max(0.05, size))) }}
      role={onToggle ? "button" : "img"}
      tabIndex={onToggle ? 0 : undefined}
      aria-label={onToggle ? (open ? "Earlier page, brought up. Click to put it back as a thumbnail" : "Earlier page as a thumbnail. Click to bring it up") : "Earlier page as a thumbnail"}
      onClick={onToggle && ((e) => { e.stopPropagation(); onToggle(); })}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={onToggle && ((e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } })}
    >
      <StaticDiagram rendered={rendered[0]} visible={visible} fx={fx.view} mode="instant" />
    </div>
  );
  if (inline || !open) return body;
  // brought up: a dimmed backdrop that closes it too
  return (
    <>
      <div className={`stage-thumb-backdrop${within ? " contained" : ""}`} data-no-draw onClick={(e) => { e.stopPropagation(); onToggle?.(); }} />
      {body}
    </>
  );
}
