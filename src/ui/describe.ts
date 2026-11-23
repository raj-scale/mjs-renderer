import type { DiagramIndex } from "../diagram/elements";
import type { ElementKey } from "../model/presentation";

const bare = (k: ElementKey) => k.replace(/^[nes]:/, "");

/** Short human-readable label for an element key. */
export function describeKey(key: ElementKey, index: DiagramIndex | null): string {
  const label = index?.labels?.get(key);
  if (label) return label;
  const edge = index?.structure.edges.get(key);
  if (edge) return `${bare(edge.from)} → ${bare(edge.to)}`;
  if (key.startsWith("e:")) {
    const m = /^e:L_(.+)_(\d+)$/.exec(key); // missing edge: best effort, ids are opaque
    return m ? m[1].replace(/_/g, " → ") : key;
  }
  if (key.startsWith("s:")) return `subgraph ${bare(key)}`;
  return bare(key);
}
