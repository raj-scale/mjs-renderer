import { allElements, renameElements } from "./tree";
import type { ElementKey, Meta } from "./presentation";

export interface Reconciliation {
  /** Groups that reference elements no longer in the diagram. */
  impacted: { groupId: string; missing: ElementKey[] }[];
  /** Diagram elements that belong to no group. */
  ungrouped: ElementKey[];
  /** True when playback may start. */
  playable: boolean;
}

/** Stands in for a group id in `impacted` when the missing elements are in the always-visible base. */
export const BASE_ID = "$base";

export function reconcile(meta: Meta, current: ReadonlySet<ElementKey>): Reconciliation {
  const grouped = new Set<ElementKey>(meta.base); // the always-visible base needs no group
  const impacted: Reconciliation["impacted"] = [];
  for (const g of meta.groups) {
    const missing = allElements(g).filter((k) => !current.has(k));
    if (missing.length) impacted.push({ groupId: g.id, missing });
    allElements(g).forEach((k) => grouped.add(k));
  }
  const baseMissing = (meta.base ?? []).filter((k) => !current.has(k));
  if (baseMissing.length) impacted.push({ groupId: BASE_ID, missing: baseMissing });
  const ungrouped = [...current].filter((k) => !grouped.has(k));
  const playable = impacted.length === 0 && ungrouped.length === 0 && meta.groups.length > 0;
  return { impacted, ungrouped, playable };
}

/** Replaces a missing key with an ungrouped one, keeping group membership and position. */
export function remapKey(meta: Meta, oldKey: ElementKey, newKey: ElementKey): Meta {
  const renamed = renameElements(meta, new Map([[oldKey, newKey]]));
  // a single rename keeps duplicates out the same way remapKeys does; the always-visible list is not touched here
  return { ...renamed, base: meta.base } as Meta;
}

/**
 * Renames elements in groups and in the always-visible list (Replace diagram, Phase 22). Keys with no entry stay as they are,
 * so an element that found no partner becomes an orphan. Two old keys never map to one new key (the matcher guarantees it);
 * if they did, the duplicate is dropped so a key still belongs to one group at most.
 */
export function remapKeys(meta: Meta, map: ReadonlyMap<ElementKey, ElementKey>): Meta {
  const next: Meta = renameElements(meta, map);
  if (meta.base) {
    const seen = new Set(next.groups.flatMap(allElements)); // a key still belongs to one place: a group wins over the base
    next.base = meta.base.map((k) => map.get(k) ?? k).filter((k) => !seen.has(k) && !!seen.add(k));
  }
  return next;
}
