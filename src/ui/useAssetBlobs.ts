import { useEffect, useState } from "react";
import type { Prop } from "../model/effects";
import { useLibrary } from "../storage/library";

/** The images that the image props of a presentation use, read from its assets folder. A missing file is left out and reported in `missing`. */
export function useAssetBlobs(name: string, props: readonly Prop[] | undefined) {
  const [state, setState] = useState<{ blobs: Record<string, Blob>; missing: string[] }>({ blobs: {}, missing: [] });
  const wanted = [...new Set((props ?? []).flatMap((p) => (p.kind === "image" ? [p.asset] : [])))].sort();
  const key = wanted.join("\n");
  useEffect(() => {
    let stale = false;
    const repo = useLibrary.getState().repo;
    if (!repo || wanted.length === 0) return setState((s) => (s.missing.length || Object.keys(s.blobs).length ? { blobs: {}, missing: [] } : s));
    void Promise.all(wanted.map((f) => repo.readAsset(name, f).then((b) => [f, b] as const, () => [f, null] as const))).then((r) => {
      if (stale) return;
      setState({ blobs: Object.fromEntries(r.filter(([, b]) => b).map(([f, b]) => [f, b as Blob])), missing: r.filter(([, b]) => !b).map(([f]) => f) });
    });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key]);
  return state;
}
