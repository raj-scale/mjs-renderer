import { useEffect, useState } from "react";
import type { Layout } from "../diagram/direction";
import { renderDiagram, type Rendered } from "../diagram/render";
import type { SourceKind } from "../model/presentation";

/** Renders `source` once per change. Pass `copies` > 1 when the same diagram is shown in several places (ids must be unique per document). */
export function useRendered(source: string | null, copies = 1, layout: Layout = "written", kind: SourceKind = "mermaid") {
  const [rendered, setRendered] = useState<Rendered[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (source === null) return;
    let stale = false;
    Promise.all(Array.from({ length: copies }, () => renderDiagram(source, layout, kind))).then(
      (r) => !stale && (setRendered(r), setError(null)),
      (e) => !stale && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      stale = true;
    };
  }, [source, copies, layout, kind]);
  return { rendered, error };
}
