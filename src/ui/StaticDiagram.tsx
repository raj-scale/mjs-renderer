import { drawProps, reducedMotion, type EffectView } from "./propLayer";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { applyVisibility, type RevealMode } from "../diagram/apply";
import type { DiagramIndex } from "../diagram/elements";
import type { Rendered } from "../diagram/render";
import type { ElementKey } from "../model/presentation";
import type { FlowStyle } from "../sync/channel";
import { applyOffsets, type Offsets } from "../diagram/reposition";
import { flowTarget } from "../diagram/flowTarget";

interface Props {
  rendered: Rendered;
  /** Elements to show, or null for everything. */
  visible: ReadonlySet<ElementKey> | null;
  mode: RevealMode;
  /** Draw at the diagram's natural size instead of shrinking to fit the container. */
  natural?: boolean;
  /** Multiplies the natural size (only with `natural`). */
  scale?: number;
  /** Elements drawn with a shadow (`data-highlight`). */
  highlighted?: ReadonlySet<ElementKey>;
  /** Arrows to animate: `dashed` turns the arrow into running dashes, `dots` runs dots along it. Both go toward the arrowhead. */
  flows?: Readonly<Record<ElementKey, FlowStyle>>;
  /** Nodes moved from where the layout put them (E5-S13); arrows and labels follow. */
  offsets?: Offsets;
  /** Props (text and images) and the effects arriving with this step, drawn into the diagram (Phase 24). */
  fx?: EffectView;
  onIndex?(index: DiagramIndex): void;
}

/** A read-only diagram that shows the elements revealed so far. Used by the player screens. */
export function StaticDiagram({ rendered, visible, mode, natural = false, scale = 1, highlighted, flows, offsets, fx, onIndex }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/\W/g, "");
  const [index, setIndex] = useState<DiagramIndex | null>(null);
  const onIndexRef = useRef(onIndex);
  onIndexRef.current = onIndex;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useLayoutEffect(() => {
    const el = host.current!;
    el.innerHTML = rendered.svg;
    const svg = el.querySelector("svg") as unknown as SVGSVGElement;
    if (natural) {
      svg.style.maxWidth = "none";
      svg.style.height = "auto";
    }
    svg.style.overflow = "visible"; // a node dragged past the layout's own box (E5-S13) must not be clipped
    const idx = rendered.buildIndex(svg);
    rendered.styled?.(svg, idx, uid); // the diagram style, if the render was asked for one (Phase 50)
    for (const [key, { els }] of idx.elements) for (const e of els) e.dataset.dpKey = key;
    // A new diagram is at full opacity until its visibility is applied. Do that now, before the browser paints and without a
    // transition, or the whole diagram shows for a moment and then fades away.
    applyVisibility(idx, visibleRef.current ?? new Set(), "instant", visibleRef.current === null);
    setIndex(idx);
    onIndexRef.current?.(idx);
  }, [rendered, natural]);

  // Natural size times zoom. Done separately from the render so zooming does not rebuild the diagram.
  useLayoutEffect(() => {
    const svg = host.current?.querySelector("svg");
    if (natural && svg) svg.style.width = `${svg.viewBox.baseVal.width * scale}px`;
  }, [natural, scale, rendered]);

  useEffect(() => {
    if (index) applyVisibility(index, visible ?? new Set(), mode, visible === null);
  }, [index, visible, mode]);

  useEffect(() => {
    if (!index) return;
    for (const [key, { els }] of index.elements) for (const e of els) e.toggleAttribute("data-highlight", !!highlighted?.has(key));
  }, [index, highlighted]);

  useLayoutEffect(() => {
    if (index) applyOffsets(index, offsets ?? {});
  }, [index, offsets]);

  // Animated arrows. The dots are a copy of the arrow's path drawn on top (so the arrow stays), removed when no longer wanted.
  useEffect(() => {
    if (!index) return;
    const added: SVGElement[] = [];
    for (const [key, { kind, els }] of index.elements) {
      if (kind !== "edge") continue;
      const path = flowTarget(els);
      if (!path) continue;
      const flow = flows?.[key];
      if (flow === "dashed") path.setAttribute("data-flow", "dashed");
      else path.removeAttribute("data-flow");
      if (flow === "dots" && (visible === null || visible.has(key))) {
        const dots = path.cloneNode(false) as SVGElement;
        for (const a of ["id", "data-dp-id", "data-dp-key", "data-hit-for", "data-flow", "style", "class"]) dots.removeAttribute(a);
        // an arrowhead inherited from a parent group would be drawn on the copy too, at the dots' stroke width
        for (const m of ["marker-start", "marker-mid", "marker-end"]) dots.setAttribute(m, "none");
        dots.setAttribute("class", "dp-flow-dots");
        dots.setAttribute("aria-hidden", "true");
        path.after(dots);
        added.push(dots);
      }
    }
    return () => added.forEach((d) => d.remove());
  }, [index, flows, visible, offsets]);

  // Props and their effects. Redrawn when the step changes; an animation plays only for a forward step (`fx.arriving`).
  useEffect(() => {
    const svg = host.current?.querySelector("svg") as SVGSVGElement | null;
    if (!index || !svg || !fx) return;
    return drawProps(svg, fx, !reducedMotion() && mode === "animated");
  }, [index, fx, mode]);

  // Auto highlight and arrow animation reach props too, keyed `prop:<id>`. Set after the props are (re)drawn, which is why this follows that effect.
  useEffect(() => {
    const layer = host.current?.querySelector("[data-dp-props]");
    if (!layer) return;
    for (const g of layer.querySelectorAll<SVGGElement>("[data-prop-id]")) {
      const key = `prop:${g.getAttribute("data-prop-id")}`;
      g.toggleAttribute("data-highlight", !!highlighted?.has(key));
      if (flows?.[key] === "dashed") g.setAttribute("data-prop-flow", "dashed");
      else g.removeAttribute("data-prop-flow");
    }
  }, [index, fx, mode, highlighted, flows]);

  return <div ref={host} className="static-diagram" />;
}
