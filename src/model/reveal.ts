import type { ElementKey, Meta } from "./presentation";
import { allElements } from "./tree";

/** Cumulative reveal: at step N, groups 1..N are visible, plus the always-visible base (Group 0). Step 0 shows only the base. */
export function visibleKeys(meta: Meta, step: number, hideBase = false): Set<ElementKey> {
  const out = new Set<ElementKey>(hideBase ? [] : meta.base); // `hideBase`: the presenter switched Group 0 off for now
  for (const g of meta.groups.slice(0, Math.max(0, step))) for (const k of allElements(g)) out.add(k);
  return out;
}

/** What the diagram contains, as needed for ordering warnings. */
export interface DiagramStructure {
  edges: Map<ElementKey, { from: ElementKey; to: ElementKey }>; // edge key -> node keys
  subgraphs: Map<ElementKey, ElementKey[]>;                      // subgraph key -> child node/subgraph keys
}

export interface OrderWarning {
  groupId: string;
  element: ElementKey;
  /** The element that is revealed later than `element`. */
  dependsOn: ElementKey;
}

/**
 * Warns when an edge is revealed before one of its endpoints, or a subgraph's
 * child is revealed before the subgraph. Elements that are never revealed
 * (ungrouped) are ignored here; they block playback separately.
 */
export function orderWarnings(meta: Meta, s: DiagramStructure): OrderWarning[] {
  const stepOf = new Map<ElementKey, number>();
  const groupOf = new Map<ElementKey, string>();
  meta.groups.forEach((g, i) => allElements(g).forEach((k) => { stepOf.set(k, i); groupOf.set(k, g.id); }));

  const out: OrderWarning[] = [];
  const check = (el: ElementKey, dep: ElementKey) => {
    const a = stepOf.get(el), b = stepOf.get(dep);
    if (a !== undefined && b !== undefined && b > a) out.push({ groupId: groupOf.get(el)!, element: el, dependsOn: dep });
  };
  for (const [edge, { from, to }] of s.edges) { check(edge, from); check(edge, to); }
  for (const [sg, children] of s.subgraphs) for (const c of children) check(c, sg);
  return out;
}
