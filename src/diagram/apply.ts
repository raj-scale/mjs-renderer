import type { ElementKey } from "../model/presentation";
import type { DiagramIndex } from "./elements";

export type RevealMode = "animated" | "instant";

/**
 * Shows exactly the `visible` elements. Hidden elements keep their layout space
 * (opacity, not display), so nothing moves between steps.
 */
export function applyVisibility(index: DiagramIndex, visible: ReadonlySet<ElementKey>, mode: RevealMode, all = false) {
  for (const [key, { els }] of index.elements) {
    const show = all || visible.has(key);
    for (const el of els) {
      el.style.transition = mode === "animated" ? "opacity 400ms ease" : "none";
      el.style.opacity = show ? "1" : "0";
      el.style.pointerEvents = show ? "" : "none";
    }
  }
}
