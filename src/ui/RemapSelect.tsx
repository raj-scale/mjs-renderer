import type { DiagramIndex } from "../diagram/elements";
import type { ElementKey } from "../model/presentation";
import { describeKey } from "./describe";
import { useSetup } from "./useSetup";

/** Replaces an element that no longer exists with one of the ungrouped elements, keeping the group's membership. */
export function RemapSelect({ from, options, index }: { from: ElementKey; options: ElementKey[]; index: DiagramIndex | null }) {
  const remap = useSetup((s) => s.remap);
  return (
    <select aria-label={`Remap ${describeKey(from, index)}`} value="" onChange={(e) => e.target.value && remap(from, e.target.value)}>
      <option value="">Remap to…</option>
      {options.map((o) => <option key={o} value={o}>{describeKey(o, index)}</option>)}
    </select>
  );
}
