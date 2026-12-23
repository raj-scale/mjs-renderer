import { useEffect, useMemo, useState } from "react";
import { extendViewBox } from "../diagram/extent";
import type { Prop } from "../model/effects";
import type { Layout } from "../diagram/direction";
import { renderDiagram, type Rendered } from "../diagram/render";
import type { SourceKind } from "../model/presentation";
import type { Theme } from "../model/style/theme";

/** Renders `source` once per change. Pass `copies` > 1 when the same diagram is shown in several places (ids must be unique per document). */
export function useRendered(source: string | null, copies = 1, layout: Layout = "written", kind: SourceKind = "mermaid", props?: readonly Prop[], baseStyle: Theme | null = null, groupColors?: Record<string, string>) {
  // a style that colours by group gets the group colours; the key keeps the diagram from being rebuilt when they are unchanged
  const colorKey = baseStyle && (baseStyle as { colorBy?: string }).colorBy === "group" ? JSON.stringify(groupColors ?? {}) : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const style = useMemo(() => (colorKey && baseStyle ? ({ ...baseStyle, groupColors: JSON.parse(colorKey) } as Theme) : baseStyle), [baseStyle, colorKey]);
  const [rendered, setRendered] = useState<Rendered[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (source === null) return;
    let stale = false;
    Promise.all(Array.from({ length: copies }, () => renderDiagram(source, layout, kind, style))).then(
      (r) => !stale && (setRendered(r), setError(null)),
      (e) => !stale && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      stale = true;
    };
  }, [source, copies, layout, kind, style]);
  const grown = useGrownCanvas(rendered, props);
  return { rendered: grown, error };
}

/**
 * Grows the canvas of each rendered diagram to hold every prop (text and images can sit outside the diagram's own area). Only the
 * resulting viewBox decides whether the diagram is rebuilt: the presentation window gets a fresh copy of the props with every snapshot
 * and the editor changes them on every drag, and neither may rebuild the diagram unless the canvas really changed.
 */
export function useGrownCanvas<T extends Rendered>(rendered: T[] | null, props?: readonly Prop[]): T[] | null {
  const grownSvgs = rendered && props?.length ? rendered.map((r) => extendViewBox(r.svg, props)) : null;
  const canvasKey = grownSvgs ? grownSvgs.map((g) => /viewBox="([^"]*)"/.exec(g)?.[1] ?? "").join("|") : "";
  return useMemo(
    () => (rendered && grownSvgs ? rendered.map((r, i) => ({ ...r, svg: grownSvgs[i] })) : rendered),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rendered, canvasKey],
  );
}
