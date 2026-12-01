import { MAX_DEPTH, findNode, numbering, type Container } from "../model/tree";
import type { Meta } from "../model/presentation";
import { useSetup } from "./useSetup";

/**
 * The structure controls of the group being edited: where in the tree you are (each step is a button), add a subgroup or a prop group
 * under the current node, and for a subgroup its name, when it starts, its order among its siblings, and delete (what it holds moves up).
 */
export function NodeBar({ meta, nodeId }: { meta: Meta; nodeId: string }) {
  const s = useSetup();
  const found = findNode(meta, nodeId);
  if (!found) return null;
  const { node, path, parent } = found;
  const nums = numbering(meta);
  const canNest = path.length < MAX_DEPTH;
  const isSub = !!parent;
  const sibs = parent?.children ?? [];
  const at = sibs.findIndex((c) => c.id === nodeId);
  const label = (n: Container, id: string) => `${nums.nodes.get(id) ?? ""} ${n.name || (n.kind === "effects" ? "Props" : n.kind ? "Subgroup" : "Group")}`.trim();

  return (
    <section className="nodebar" data-testid="nodebar" aria-label="Subgroups">
      <div className="nb-row">
        <h3>Subgroups</h3>
        <nav className="nb-path" aria-label="Where you are in the group">
          {path.map((id, i) => {
            const n = findNode(meta, id)!.node;
            return (
              <span key={id}>
                {i > 0 && <span aria-hidden="true"> › </span>}
                <button className={`small${id === nodeId ? " on" : ""}`} aria-current={id === nodeId ? "true" : undefined} onClick={() => s.setActiveNode(id, true)}>{label(n, id)}</button>
              </span>
            );
          })}
        </nav>
        <span className="nb-add">
          <button className="small" disabled={!canNest} data-testid="add-subgroup" title={canNest ? "Add a subgroup for diagram elements under this one" : `Subgroups go ${MAX_DEPTH} levels deep at most`} onClick={() => s.addSubgroup(nodeId, "elements")}>＋ Subgroup</button>
          <button className="small" disabled={!canNest} data-testid="add-prop-group" title={canNest ? "Add a group for props and their effects under this one" : `Subgroups go ${MAX_DEPTH} levels deep at most`} onClick={() => s.addSubgroup(nodeId, "effects")}>＋ Prop group</button>
        </span>
      </div>
      {isSub && (
        <div className="nb-row">
          <label className="nb-name">
            Name
            <input value={node.name ?? ""} maxLength={80} aria-label={`Name of subgroup ${nums.nodes.get(nodeId)}`} onChange={(e) => s.renameNode(nodeId, e.target.value)} />
          </label>
          <label className="nb-timing">
            Starts
            <select aria-label="When this subgroup starts" value={node.timing ?? "with"} onChange={(e) => s.setNodeTiming(nodeId, { timing: e.target.value as "with" | "after" })}>
              <option value="with">with its parent</option>
              <option value="after">after the ones before it</option>
            </select>
          </label>
          <label className="nb-timing">
            delay
            <input type="number" min={0} max={60} step={0.1} value={node.delay ?? 0} aria-label="Delay in seconds" onChange={(e) => e.target.value !== "" && s.setNodeTiming(nodeId, { delay: Number(e.target.value) })} /> s
          </label>
          <span className="nb-move">
            <button className="small" disabled={at <= 0} aria-label="Move this subgroup up" onClick={() => s.moveNode(nodeId, -1)}>↑</button>
            <button className="small" disabled={at < 0 || at >= sibs.length - 1} aria-label="Move this subgroup down" onClick={() => s.moveNode(nodeId, 1)}>↓</button>
            <button className="small danger" data-testid="delete-subgroup" title="Delete this subgroup; what it holds moves up to its parent" onClick={() => s.deleteNode(nodeId)}>Delete subgroup</button>
          </span>
        </div>
      )}
    </section>
  );
}
