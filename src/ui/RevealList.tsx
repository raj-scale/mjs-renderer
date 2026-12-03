import type { Meta } from "../model/presentation";
import { locate, type Container } from "../model/tree";
import { RevealForm } from "./RevealForm";
import { useSetup } from "./useSetup";

/**
 * How the props of the group or prop group being edited appear (Phase 34), so the style can be changed from the Groups side too: one
 * Reveal style form for each prop it holds, plus the prop selected in the tree when another group holds it.
 */
export function RevealList({ meta, node, onPreview }: { meta: Meta; node: Container; onPreview(id: string): void }) {
  const s = useSetup();
  const ids = [...(node.props ?? [])];
  if (s.selectedProp && !ids.includes(s.selectedProp) && locate(meta, { t: "prop", id: s.selectedProp }).owner) ids.push(s.selectedProp);
  const props = ids.flatMap((id) => (meta.props ?? []).filter((p) => p.id === id));
  if (props.length === 0) return null;
  return (
    <div className="reveal-list" data-testid="reveal-list">
      <h3>How props appear</h3>
      <p className="hint">Each prop of this group: pick a style, and for the pen how fast it draws. The same form is in the Props tab.</p>
      {props.map((p) => <RevealForm key={p.id} meta={meta} prop={p} scope="group" onPreview={onPreview} />)}
    </div>
  );
}
