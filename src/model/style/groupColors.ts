// Colour by group (Phase 56): a style with `colorBy: "group"` paints each element in the colour of the group it is in.
import { allElements, type Container } from "../tree";

/** Element key to the colour of the group that holds it (a group with no colour of its own adds nothing). */
export function groupColorMap(meta: { groups: readonly Container[] & { color?: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const g of meta.groups as (Container & { color?: string })[]) {
    if (!g.color) continue;
    for (const key of allElements(g)) out[key] ??= g.color;
  }
  return out;
}
