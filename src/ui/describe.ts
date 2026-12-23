import type { DiagramIndex } from "../diagram/elements";
import type { ElementKey, Group } from "../model/presentation";
import type { Prop } from "../model/effects";
import { displayName } from "../model/presentation";
import { allElements } from "../model/tree";
import { flattenProps } from "../model/effects";
import { propName } from "./propText";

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

/**
 * What the next step reveals, for the presenter's progress strip: its name, then up to `max` of what it brings in (diagram elements,
 * then props), and how many more there are. A page step says so. `position` is the step's place in its presentation (0-based).
 */
export function describeNext(group: Group, position: number, props: readonly Prop[] | undefined, index: DiagramIndex | null, max = 3): { title: string; items: string[]; more: number } {
  const title = group.page ? `Page: ${group.page.name ?? group.name}` : displayName(group, position);
  const byId = new Map((props ?? []).map((p) => [p.id, p]));
  const all = [
    ...allElements(group).map((k) => describeKey(k, index)),
    ...flattenProps(group).map((id) => (byId.get(id) ? propName(byId.get(id)!) : id)),
  ].filter((t, i, a) => t && a.indexOf(t) === i);
  return { title, items: all.slice(0, max), more: Math.max(0, all.length - max) };
}
