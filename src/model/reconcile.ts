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
    const missing = g.elements.filter((k) => !current.has(k));
    if (missing.length) impacted.push({ groupId: g.id, missing });
    g.elements.forEach((k) => grouped.add(k));
  }
  const baseMissing = (meta.base ?? []).filter((k) => !current.has(k));
  if (baseMissing.length) impacted.push({ groupId: BASE_ID, missing: baseMissing });
  const ungrouped = [...current].filter((k) => !grouped.has(k));
  const playable = impacted.length === 0 && ungrouped.length === 0 && meta.groups.length > 0;
  return { impacted, ungrouped, playable };
}

/** Replaces a missing key with an ungrouped one, keeping group membership and position. */
export function remapKey(meta: Meta, oldKey: ElementKey, newKey: ElementKey): Meta {
  return {
    ...meta,
    groups: meta.groups.map((g) => ({ ...g, elements: g.elements.map((k) => (k === oldKey ? newKey : k)) })),
  };
}

/**
 * Renames elements in groups and in the always-visible list (Replace diagram, Phase 22). Keys with no entry stay as they are,
 * so an element that found no partner becomes an orphan. Two old keys never map to one new key (the matcher guarantees it);
 * if they did, the duplicate is dropped so a key still belongs to one group at most.
 */
export function remapKeys(meta: Meta, map: ReadonlyMap<ElementKey, ElementKey>): Meta {
  const seen = new Set<ElementKey>();
  const rename = (keys: readonly ElementKey[]) => keys.map((k) => map.get(k) ?? k).filter((k) => !seen.has(k) && !!seen.add(k));
  const groups = meta.groups.map((g) => ({ ...g, elements: rename(g.elements) }));
  const next: Meta = { ...meta, groups };
  if (meta.base) next.base = rename(meta.base);
  return next;
}
