import type { DiagramIndex } from "../elements";
import { unionRect } from "../geometry";
import type { Fingerprint } from "./match";

/** Fingerprints every unit of a laid-out diagram. Browser only. Units that draw nothing are left out. */
export function fingerprints(index: DiagramIndex, svg: Element): Fingerprint[] {
  const c = svg.getBoundingClientRect();
  if (!(c.width > 0 && c.height > 0)) return [];
  const out: Fingerprint[] = [];
  for (const [key, e] of index.elements) {
    const b = unionRect(e.els);
    if (!b) continue;
    const text = e.els.filter((l) => l.localName === "text").map((l) => l.textContent ?? "").join(" ").replace(/\s+/g, " ").trim();
    out.push({
      key,
      kind: e.kind === "edge" ? "edge" : "node",
      text,
      shapes: [...new Set(e.els.map((l) => l.localName))].sort().join(","),
      cx: ((b.left + b.right) / 2 - c.left) / c.width,
      cy: ((b.top + b.bottom) / 2 - c.top) / c.height,
      w: (b.right - b.left) / c.width,
      h: (b.bottom - b.top) / c.height,
    });
  }
  return out;
}
