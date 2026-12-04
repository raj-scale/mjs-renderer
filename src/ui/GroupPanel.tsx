import { useEffect, useMemo, useState } from "react";
import { allElements, allProps, locate, type Container } from "../model/tree";
import { GroupTree, NO_HIGHLIGHT, type Highlight } from "./GroupTree";
import { UnassignedProps } from "./UnassignedProps";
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
import { isPinned } from "../model/effects";
import { propKindWord, propName } from "./propText";
import { Modal } from "./Modal";
import { GroupSortContext } from "./groupSort";
import { useSetup } from "./useSetup";
import { useLibrary } from "../storage/library";

const PAGE_MIME = "application/x-dp-page";

interface Props {
  /** Image prop asset name to a URL for its thumbnail. */
  thumbs?: Readonly<Record<string, string>>;
  meta: Meta;
  index: DiagramIndex | null;
  recon: Reconciliation | null;
  warnings: OrderWarning[];
}

/** The list of groups in reveal order, with the step preview and reveal style above it. */
export function GroupPanel({ meta, index, recon, warnings, thumbs = {} }: Props) {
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
  const hl = useMemo(() => highlightFor(meta, s.selection, s.selectedProp), [meta, s.selection, s.selectedProp]);
  const open = useOpenState(s.name);
  // Selecting something brings the first row that owns or refers to it into view
  useEffect(() => {
    if (hl.owner.size + hl.refs.size === 0) return;
    document.querySelector<HTMLElement>(".gtree .hl-owner, .gtree .hl-ref")?.scrollIntoView({ block: "nearest" });
  }, [hl]);
  const emptyIds = meta.groups.filter((g) => !g.page && allElements(g).length === 0).map((g) => g.id);
  const impacted = new Map(recon?.impacted.map((i) => [i.groupId, i.missing.length]));

  // A page dragged from the Pages list is dropped between groups: the position is decided by the card the pointer is over
  const onListDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(PAGE_MIME)) e.preventDefault();
  };
  const onListDrop = (e: React.DragEvent) => {
    const page = e.dataTransfer.getData(PAGE_MIME);
    if (!page) return;
    e.preventDefault();
    const cards = [...e.currentTarget.querySelectorAll<HTMLElement>(".group-block")];
    const at = cards.findIndex((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    s.addPageGroup(page, at < 0 ? meta.groups.length : at);
  };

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
      <div className="always-visible" data-testid="always-visible">
        <h2>Group 0: always visible{meta.base?.length ? ` (${meta.base.length})` : ""}</h2>
        <p className="hint">Elements here are on screen from the start, stay on screen at every step, and are not in any numbered group. Text and images can be pinned to a screen corner from the Props tab.</p>
        <div className="create">
          <button disabled={selection.length === 0} onClick={() => s.markBase(selection)} title="Show the selected elements from step 0, outside any group">
            Add selection to Group 0 ({selection.length})
          </button>
        </div>
        {sourceKind(meta) === "svg" && (
          <>
            <h2>Shortcuts</h2>
            <div className="create">
              <button disabled={selection.length === 0 || !index} data-testid="select-inside" onClick={selectInside} title="Add everything that lies inside the selected shapes (their labels and parts)">
                Select inside ({selection.length})
              </button>
              <button disabled={!index || (recon?.ungrouped.length ?? 0) === 0} data-testid="draft-groups" onClick={draft} title="One group per top-level shape in reading order, holding what is inside it; only elements not yet in a group">
                Draft groups from ungrouped
              </button>
            </div>
          </>
        )}
        {(meta.props ?? []).filter(isPinned).map((p) => (
          <div className="base-item" key={p.id} data-testid="pinned-item">
            <span>{propKindWord(p)}: {propName(p, 24)} (pinned {p.pin.corner === "tl" ? "top left" : p.pin.corner === "tr" ? "top right" : p.pin.corner === "bl" ? "bottom left" : "bottom right"})</span>
            <button className="small" aria-label={`Unpin ${propName(p, 24)}`} onClick={() => s.patchProp(p.id, { pin: undefined })}>×</button>
          </div>
        ))}
        {meta.base?.map((k) => (
          <div className="base-item" key={k} data-testid="base-item">
            <span>{describeKey(k, index)}</span>
            <button className="small" aria-label={`Stop keeping ${describeKey(k, index)} always visible`} onClick={() => s.unmarkBase([k])}>×</button>
          </div>
        ))}
      </div>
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

      <div data-testid="drop-zone-pages" onDragOver={onListDragOver} onDrop={onListDrop}>
      <GroupSortContext meta={meta}>
        {meta.groups.map((g, i) => (
          <div key={g.id} className="group-block">
            <GroupCard group={g} index={i} missing={impacted.get(g.id) ?? 0} orderWarnings={warnings.filter((w) => w.groupId === g.id).length} open={hasTree(g) ? open.isOpen(g.id, true) : null} onToggle={() => open.toggle(g.id, true)} hl={hl} />
            {hasTree(g) && open.isOpen(g.id, true) && <GroupTree meta={meta} group={g} groupIndex={i} index={index} thumbs={thumbs} hl={hl} openState={open} />}
          </div>
        ))}
      </GroupSortContext>
      </div>
      <PagesSection meta={meta} />
      <UnassignedProps meta={meta} thumbs={thumbs} />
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
  /** Whether the group's tree is shown, or null when the group has no subgroups or props (nothing to open). */
  open: boolean | null;
  onToggle(): void;
  hl: Highlight;
}

/** One group in the list. Drag the handle to move it; click it to edit it in the group editor. */
function GroupCard({ group: g, index: i, missing, orderWarnings, open, onToggle, hl }: CardProps) {
  const s = useSetup();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: g.id });
  const color = colorOf(g, i);
  const active = s.activeGroupId === g.id;
  return (
    <div
      ref={setNodeRef}
      className={`group compact${missing ? " impacted" : ""}${active ? " active" : ""}${hl.owner.has(g.id) ? " hl-owner" : ""}${hl.refs.has(g.id) ? " hl-ref" : ""}`}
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
      data-node-id={g.id}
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
      {open !== null && <button className="disc" aria-label={`${open ? "Collapse" : "Expand"} the contents of group ${i + 1}`} aria-expanded={open} onClick={(e) => { e.stopPropagation(); onToggle(); }}>{open ? "▾" : "▸"}</button>}
      <span className="num">{i + 1}.</span>
      {g.page && <span className="page-mark" title={`Shows the page "${g.page.name}"`} aria-hidden="true">▤</span>}
      <button className="gname" aria-label={`Edit group ${i + 1}: ${displayName(g, i)}`} onClick={() => s.setActive(g.id)}>{displayName(g, i)}</button>
      <span className="badges">
        {g.label?.trim() && <span className="badge" title={`Label: ${g.label}`} aria-label="Has a label">Aa</span>}
        {g.notes.trim() && <span className="badge" title="Has narration" aria-label="Has narration">✎</span>}
        {missing > 0 && <span className="badge bad" title={`${missing} missing element${missing > 1 ? "s" : ""}`}>⚠ {missing} missing</span>}
        {orderWarnings > 0 && <span className="badge warn" title="An edge or child appears before what it connects to">⚠ order</span>}
        {(g.children?.length || g.props?.length) ? <span className="count sub" title="Subgroups and props in this group">{countNodesBelow(g)} sub · {allProps(g).length} props</span> : null}
        {g.page ? (
          <>
            <span className="badge page" title={`Fades to the page "${g.page.name}"`}>page: {g.page.name}</span>
            <button className="small" aria-label={`Delete page group ${i + 1}`} title="Remove this page group" onClick={(e) => { e.stopPropagation(); s.removeGroup(g.id); }}>×</button>
          </>
        ) : (
          <span className="count" title="Elements in this group">{allElements(g).length}</span>
        )}
        {!g.page && allElements(g).length === 0 && (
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

/** A group has something to open when it has subgroups or props (its plain element list is in the editor). */
const hasTree = (g: Group) => !!(g.children?.length || g.props?.length);
const countNodesBelow = (n: Container): number => (n.children ?? []).reduce((c, k) => c + 1 + countNodesBelow(k), 0);

/** The nodes and leaves that own or refer to what is selected, so their rows can be marked. */
export function highlightFor(meta: Meta, selection: ReadonlySet<string>, selectedProp: string | null): Highlight {
  const owner = new Set<string>(), refs = new Set<string>(), anc = new Set<string>();
  if (selection.size === 0 && !selectedProp) return NO_HIGHLIGHT;
  const add = (ref: Parameters<typeof locate>[1], leaf: string) => {
    const loc = locate(meta, ref);
    if (loc.owner) { owner.add(loc.owner[loc.owner.length - 1]); owner.add(leaf); }
    loc.refs.forEach((r) => refs.add(r.nodeId));
    loc.ancestors.forEach((a) => anc.add(a));
  };
  selection.forEach((key) => add({ t: "element", key }, `el:${key}`));
  if (selectedProp) add({ t: "prop", id: selectedProp }, `prop:${selectedProp}`);
  return { owner, refs, anc };
}

/** Which tree nodes are open, remembered for this presentation in this browser. A node not mentioned is open. */
function useOpenState(name: string) {
  const key = `dp.treeClosed:${name}`;
  const read = (): Set<string> => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]); } catch { return new Set(); }
  };
  const [closed, setClosed] = useState<Set<string>>(read);
  useEffect(() => setClosed(read()), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    isOpen: (id: string, def: boolean) => (closed.has(id) ? false : def),
    toggle: (id: string, def: boolean) => {
      const next = new Set(closed);
      if (next.has(id)) next.delete(id);
      else if (def) next.add(id);
      setClosed(next);
      try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* not remembered */ }
    },
  };
}

/** The other presentations of the library, to drag into the sequence as page groups (Phase 41). */
function PagesSection({ meta }: { meta: Meta }) {
  const s = useSetup();
  const entries = useLibrary((l) => l.entries);
  const pages = entries.filter((e) => e.status === "ok" && e.name.toLowerCase() !== s.name.toLowerCase());
  return (
    <div className="pages-section" data-testid="pages-section">
      <h2>Pages</h2>
      <p className="hint">
        A page group shows another presentation: the page on screen fades out and the other one fades in, then its own groups step in.
        Drag one into the list below, or press Add.
      </p>
      {pages.length === 0 && <p className="hint">There are no other presentations in the library to use as pages.</p>}
      {pages.map((e) => (
        <div
          key={e.name}
          className="page-item"
          data-testid="page-item"
          draggable
          onDragStart={(ev) => { ev.dataTransfer.setData(PAGE_MIME, e.name); ev.dataTransfer.setData("text/plain", e.name); ev.dataTransfer.effectAllowed = "copy"; }}
        >
          <span className="page-mark" aria-hidden="true">▤</span>
          <span className="pname" title={e.name}>{e.name}</span>
          <span className="count" title="Groups in this presentation">{e.groupCount}</span>
          <button className="small" aria-label={`Add page group ${e.name}`} onClick={() => s.addPageGroup(e.name)} disabled={meta.groups.length >= 200}>Add</button>
        </div>
      ))}
    </div>
  );
}
