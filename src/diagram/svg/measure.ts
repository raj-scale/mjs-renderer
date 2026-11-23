import type { DiagramIndex } from "../elements";
import { unionRect } from "../geometry";
import type { Item } from "./glue";

/** Measures units for containment and drafting. Browser only (needs layout); units that draw nothing are left out. */
export function measureItems(index: DiagramIndex, keys?: Iterable<string>): Item[] {
  const out: Item[] = [];
  for (const key of keys ?? index.elements.keys()) {
    const e = index.elements.get(key);
    const box = e && unionRect(e.els);
    if (!e || !box) continue;
    out.push({ key, kind: e.kind === "edge" ? "edge" : "node", text: e.els.every((l) => l.localName === "text"), box });
  }
  return out;
}
