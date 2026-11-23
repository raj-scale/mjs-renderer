import { useState } from "react";
import { descendants, draftGroups, parents } from "../diagram/svg/glue";
import { measureItems } from "../diagram/svg/measure";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DiagramIndex } from "../diagram/elements";
import { displayName, sourceKind, type Group, type Meta } from "../model/presentation";
import { describeKey } from "./describe";
import type { Reconciliation } from "../model/reconcile";
import type { OrderWarning } from "../model/reveal";
import { colorOf } from "./colors";
import { Modal } from "./Modal";
import { GroupSortContext } from "./groupSort";
import { useSetup } from "./useSetup";

interface Props {
  meta: Meta;
  index: DiagramIndex | null;
  recon: Reconciliation | null;
  warnings: OrderWarning[];
}

/** The list of groups in reveal order, with the step preview and reveal style above it. */
export function GroupPanel({ meta, index, recon, warnings }: Props) {
  const s = useSetup();
  const selection = [...s.selection];
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const startNaming = () => { setNewName(`Group ${meta.groups.length + 1}`); setNaming(true); };
  const createEmpty = () => {
    s.addGroup(newName.trim() || `Group ${meta.groups.length + 1}`, []);
    setNaming(false);
  };
  /** Selection plus everything inside the selected shapes, by containment of their visible boxes. */
  const selectInside = () => {
    if (!index) return;
    const items = measureItems(index);
    const par = parents(items);
    s.select(new Set([...selection, ...selection.flatMap((k) => descendants(k, par))]));
  };
  const draft = () => {
    if (!index || !recon) return;
    s.addGroups(draftGroups(measureItems(index, recon.ungrouped), index.labels ?? new Map()));
  };
  const emptyIds = meta.groups.filter((g) => g.elements.length === 0).map((g) => g.id);
  const impacted = new Map(recon?.impacted.map((i) => [i.groupId, i.missing.length]));

  return (
    <div className="groups">
      <PreviewBar meta={meta} />

      <h2>Groups</h2>
      <div className="create">
        <button className="primary" disabled={selection.length === 0} onClick={() => s.addGroup(`Group ${meta.groups.length + 1}`, selection)}>
          Create group from selection ({selection.length})
        </button>
        <button onClick={startNaming} title="Create a group with no elements and add elements to it later">New empty group…</button>
      </div>
      {naming && (
        <Modal title="New empty group" onClose={() => setNaming(false)}>
          <form onSubmit={(e) => { e.preventDefault(); createEmpty(); }}>
            <label>
              Name of the new group
              <input value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <div className="buttons">
              <button type="button" onClick={() => setNaming(false)}>Cancel</button>
              <button type="submit" className="primary">Create</button>
            </div>
          </form>
        </Modal>
      )}
      {sourceKind(meta) === "svg" && (
        <div className="always-visible" data-testid="always-visible">
          <h2>Always visible{meta.base?.length ? ` (${meta.base.length})` : ""}</h2>
          <p className="hint">A title or other part that is on screen from the start and is not in any group.</p>
          <div className="create">
            <button disabled={selection.length === 0} onClick={() => s.markBase(selection)} title="Show the selected elements from step 0, outside any group">
              Mark selection always visible ({selection.length})
            </button>
          </div>
          <h2>Shortcuts</h2>
          <div className="create">
            <button disabled={selection.length === 0 || !index} data-testid="select-inside" onClick={selectInside} title="Add everything that lies inside the selected shapes (their labels and parts)">
              Select inside ({selection.length})
            </button>
            <button disabled={!index || (recon?.ungrouped.length ?? 0) === 0} data-testid="draft-groups" onClick={draft} title="One group per top-level shape in reading order, holding what is inside it; only elements not yet in a group">
              Draft groups from ungrouped
            </button>
          </div>
          {meta.base?.map((k) => (
            <div className="base-item" key={k} data-testid="base-item">
              <span>{describeKey(k, index)}</span>
              <button className="small" aria-label={`Stop keeping ${describeKey(k, index)} always visible`} onClick={() => s.unmarkBase([k])}>×</button>
            </div>
          ))}
        </div>
      )}
      {emptyIds.length > 0 && (
        <div className="create">
          <button
            className="danger"
            title="Remove every group that has no elements"
            onClick={() => emptyIds.forEach((id) => s.removeGroup(id))}
          >
            Delete empty groups ({emptyIds.length})
          </button>
        </div>
      )}
      {meta.groups.length === 0 && <p className="hint">Select elements in the diagram (click, shift-click, or drag a box), then create a group.</p>}
      {meta.groups.length > 1 && <p className="hint">Drag ⠿ to change the order groups appear in.</p>}

      <GroupSortContext meta={meta}>
        {meta.groups.map((g, i) => (
          <GroupCard key={g.id} group={g} index={i} missing={impacted.get(g.id) ?? 0} orderWarnings={warnings.filter((w) => w.groupId === g.id).length} />
        ))}
      </GroupSortContext>
    </div>
  );
}

/**
 * Step through the reveal in the editor, and choose how elements appear when presenting. Selecting a group
 * already shows the diagram up to its step; "Show full diagram" in the group editor shows everything again.
 */
function PreviewBar({ meta }: { meta: Meta }) {
  const s = useSetup();
  const total = meta.groups.length;
  const step = s.previewStep;
  return (
    <div className="preview-block">
      <h2>Build-up</h2>
      <div className="preview-bar" role="group" aria-label="Preview">
        <button className="small" disabled={step === null || step <= 0} onClick={() => s.setPreview(Math.max(0, (step ?? 0) - 1))}>◀ Prev</button>
        <span data-testid="preview-step">{step === null ? "Full diagram" : `Step ${step} of ${total}`}</span>
        <button className="small" disabled={total === 0 || step === total} onClick={() => s.setPreview(Math.min(total, (step ?? 0) + 1))}>Next ▶</button>
      </div>
      <label className="mode">
        Reveal style{" "}
        <select value={meta.defaultRevealMode} onChange={(e) => s.setMode(e.target.value as Meta["defaultRevealMode"])}>
          <option value="animated">Animated</option>
          <option value="instant">Instant</option>
        </select>
      </label>
    </div>
  );
}

interface CardProps {
  group: Group;
  index: number;
  missing: number;
  orderWarnings: number;
}

/** One group in the list. Drag the handle to move it; click it to edit it in the group editor. */
function GroupCard({ group: g, index: i, missing, orderWarnings }: CardProps) {
  const s = useSetup();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: g.id });
  const color = colorOf(g, i);
  const active = s.activeGroupId === g.id;
  return (
    <div
      ref={setNodeRef}
      className={`group compact${missing ? " impacted" : ""}${active ? " active" : ""}`}
      style={{
        borderLeftColor: color,
        ["--gc" as string]: color,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        position: "relative",
        zIndex: isDragging ? 2 : undefined,
      }}
      data-testid={`group-${i}`}
      data-group-id={g.id}
      aria-current={active ? "true" : undefined}
      onClick={() => s.setActive(g.id)}
    >
      <button
        ref={setActivatorNodeRef}
        className="handle"
        aria-label={`Drag to reorder ${displayName(g, i)}`}
        title="Drag to change the order of this group"
        {...attributes}
        {...listeners}
      >⠿</button>
      <span className="num">{i + 1}.</span>
      <button className="gname" aria-label={`Edit group ${i + 1}: ${displayName(g, i)}`} onClick={() => s.setActive(g.id)}>{displayName(g, i)}</button>
      <span className="badges">
        {g.label?.trim() && <span className="badge" title={`Label: ${g.label}`} aria-label="Has a label">Aa</span>}
        {g.notes.trim() && <span className="badge" title="Has narration" aria-label="Has narration">✎</span>}
        {missing > 0 && <span className="badge bad" title={`${missing} missing element${missing > 1 ? "s" : ""}`}>⚠ {missing} missing</span>}
        {orderWarnings > 0 && <span className="badge warn" title="An edge or child appears before what it connects to">⚠ order</span>}
        <span className="count" title="Elements in this group">{g.elements.length}</span>
        {g.elements.length === 0 && (
          <button
            className="small"
            aria-label={`Delete empty group ${i + 1}`}
            title="Delete this empty group"
            onClick={(e) => { e.stopPropagation(); s.removeGroup(g.id); }}
          >×</button>
        )}
      </span>
    </div>
  );
}
