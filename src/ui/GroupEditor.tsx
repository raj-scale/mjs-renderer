import { TransitionOutForm } from "./TransitionOutForm";
import type { DiagramIndex } from "../diagram/elements";
import { MAX_FOOTNOTE, MAX_LABEL, displayName, type ElementKey, type Meta } from "../model/presentation";
import type { Reconciliation } from "../model/reconcile";
import type { OrderWarning } from "../model/reveal";
import { colorOf } from "./colors";
import { describeKey } from "./describe";
import { RemapSelect } from "./RemapSelect";
import { EffectsEditor } from "./EffectsEditor";
import { NodeBar } from "./NodeBar";
import { allElements, findNode, type Container } from "../model/tree";
import { useSetup } from "./useSetup";
import { useLibrary } from "../storage/library";
import { usePages } from "./usePages";
import { describeProblem, flowProblems } from "../model/flow";
import { DEFAULT_PAGE_FADE, MAX_PAGE_FADE, MIN_PAGE_FADE } from "../model/presentation";

interface Props {
  meta: Meta;
  index: DiagramIndex | null;
  recon: Reconciliation | null;
  warnings: OrderWarning[];
  /** True when the label as placed covers part of the diagram. */
  labelCovers?: boolean;
  /** Plays the group's effects on the canvas (Phase 25). */
  onPlayEffects?(): void;
  /** Plays how a prop appears (its group's step is shown). */
  onPreviewProp?(id: string): void;
}

/**
 * The selected group's details in a large panel: its name, its narration in a big text area, and its
 * elements. Select a group by clicking its card in the list or any of its elements in the diagram.
 */
export function GroupEditor({ meta, index, recon, warnings, labelCovers = false, onPlayEffects, onPreviewProp }: Props) {
  const s = useSetup();
  const i = meta.groups.findIndex((g) => g.id === s.activeGroupId);
  const g = meta.groups[i];

  if (!g) {
    return (
      <section className="editor empty" data-testid="editor-panel" aria-label="Group details">
        <p>
          {meta.groups.length === 0
            ? "Select elements in the diagram and create a group. Its name and narration are edited here."
            : "Select a group in the list, or click one of its elements in the diagram, to edit its name and narration here."}
        </p>
      </section>
    );
  }

  if (g.page) return <PageGroupEditor meta={meta} index={i} />;

  // The node being edited: the group itself, or one of its subgroups (Phase 29)
  const nodeFound = s.activeNodeId ? findNode(meta, s.activeNodeId) : null;
  const node: Container = nodeFound && nodeFound.path[0] === g.id ? nodeFound.node : g;
  const missing = recon?.impacted.find((m) => m.groupId === g.id)?.missing ?? [];
  const selection = [...s.selection];
  const gWarnings = warnings.filter((w) => w.groupId === g.id);
  const color = colorOf(g, i);

  const hasLabel = !!g.label?.trim();
  const labelLength = (g.label ?? "").length;

  return (
    <section className="editor" data-testid="editor-panel" aria-label="Group details" style={{ ["--gc" as string]: color }}>
      <header className="ed-head">
        <span className="ed-dot" style={{ background: color }} aria-hidden="true" />
        <div className="ed-title">
          <span className="ed-kicker">Group {i + 1} of {meta.groups.length}</span>
          <input
            className="ed-name"
            aria-label={`Name of group ${i + 1}`}
            placeholder={`Group ${i + 1}`}
            title="The name this group has in the list. Optional."
            value={g.name}
            onChange={(e) => s.editGroup(g.id, { name: e.target.value })}
          />
        </div>
        <div className="ed-tools">
          <label className="check" title="Checked: show every element, including the groups that appear after this one and anything not yet grouped. Unchecked: show the diagram as it is at this group's step.">
            <input type="checkbox" checked={s.previewStep === null} onChange={(e) => s.setPreview(e.target.checked ? null : i + 1)} />
            Show full diagram
          </label>
          <span className="ed-sep" aria-hidden="true" />
          <button title="Select this group's elements in the diagram" onClick={() => s.select(allElements(node).filter((k) => !missing.includes(k)))}>Select elements</button>
          <button disabled={selection.length === 0} title={node === g ? "Move the selected elements into this group" : "Move the selected elements into the selected subgroup"} onClick={() => s.addToGroup(node.id, selection)}>Add selection</button>
          <button className="danger" aria-label={`Delete group ${i + 1}`} onClick={() => s.removeGroup(g.id)}>Delete</button>
        </div>
      </header>

      <div className="ed-body">
        <section className="ed-card ed-narration">
          <h2 className="ed-h">Narration</h2>
          <p className="ed-sub">What you will say at this step. It appears on the control screen when this group appears.</p>
          <textarea
            aria-label={`Narration for ${displayName(g, i)}`}
            placeholder="What will you say at this step?"
            value={g.notes}
            onChange={(e) => s.editGroup(g.id, { notes: e.target.value })}
          />
        </section>
        <section className="ed-card ed-footnote">
          <h2 className="ed-h">Footnote</h2>
          <p className="ed-sub">One line shown at the bottom of the slide at this step. The presenter can switch footnotes off.</p>
          <input
            type="text"
            aria-label={`Footnote for ${displayName(g, i)}`}
            data-testid="footnote-input"
            maxLength={MAX_FOOTNOTE}
            placeholder="A line for the audience to read"
            value={g.footnote ?? ""}
            onChange={(e) => s.editGroup(g.id, { footnote: e.target.value })}
          />
        </section>

        <div className="ed-side">
          <section className="ed-card ed-labelcard">
            <h2 className="ed-h">Label on the diagram</h2>
            <p className="ed-sub">Optional. One line of text shown next to this group while it is active.</p>
            <div className="ed-field">
              <input
                aria-label={`Label of group ${i + 1}`}
                placeholder="For example: Entry point"
                maxLength={MAX_LABEL}
                value={g.label ?? ""}
                onChange={(e) => s.editGroup(g.id, { label: e.target.value })}
              />
              {labelLength > 0 && <span className="ed-count" aria-hidden="true">{labelLength}/{MAX_LABEL}</span>}
            </div>
            {hasLabel && (
              <div className="ed-labelopts">
                <label className="check plain">
                  <input type="checkbox" checked={g.showLabel !== false} onChange={(e) => s.editGroup(g.id, { showLabel: e.target.checked })} />
                  Show in presentation
                </label>
                <div className="ed-placement">
                  <span className={`pill${g.labelOffset ? " hand" : ""}`} data-testid="label-placement">
                    {g.labelOffset ? "Placed by hand" : "Placed automatically"}
                  </span>
                  <button className="small" disabled={!g.labelOffset} onClick={() => s.editGroup(g.id, { labelOffset: null })} title="Go back to automatic placement">Reset to auto</button>
                </div>
                <p className="ed-sub">Drag the label in the diagram to place it yourself.</p>
                {labelCovers && (
                  <p className="ed-alert" role="status" data-testid="label-covers">⚠ This label covers part of the diagram.</p>
                )}
              </div>
            )}
          </section>

          <section className="ed-card ed-elements" data-testid="editor-elements">
            <h2 className="ed-h">Elements ({(node.elements ?? []).length})</h2>
            {missing.length > 0 && (
              <p className="ed-alert bad">
                {missing.length} element{missing.length > 1 ? "s" : ""} no longer in the diagram. Remap to an ungrouped element, or remove.
              </p>
            )}
            <ul className="ed-list">
              {(node.elements ?? []).map((k: ElementKey) => {
                const isMissing = missing.includes(k);
                return (
                  <li key={k} className={isMissing ? "missing" : ""}>
                    <span className="ed-el">{describeKey(k, index)}{isMissing ? " (missing)" : ""}</span>
                    <span className="ed-el-actions">
                      {isMissing && recon && recon.ungrouped.length > 0 && <RemapSelect from={k} options={recon.ungrouped} index={index} />}
                      <button className="small" aria-label={`Remove ${describeKey(k, index)} from group`} title="Remove from this group" onClick={() => s.removeFromGroup(g.id, [k])}>×</button>
                    </span>
                  </li>
                );
              })}
              {(node.elements ?? []).length === 0 && <li className="none">{node === g ? "Empty group" : "No elements here"}</li>}
            </ul>
            {gWarnings.map((w) => (
              <p key={w.element + w.dependsOn} className="ed-alert">
                ⚠ {describeKey(w.element, index)} appears before {describeKey(w.dependsOn, index)}
              </p>
            ))}
          </section>
        </div>
        <NodeBar meta={meta} nodeId={node.id} />
        <EffectsEditor meta={meta} node={node} index={index} onPlay={() => onPlayEffects?.()} onPreviewProp={(id) => onPreviewProp?.(id)} />
      </div>
    </section>
  );
}

/** The editor of a page group (Phase 41): which page, how it comes in, and what to say at the entry step. */
function PageGroupEditor({ meta, index: i }: { meta: Meta; index: number }) {
  const s = useSetup();
  const g = meta.groups[i];
  const page = g.page!;
  const entries = useLibrary((l) => l.entries).filter((e) => e.status === "ok" && e.name.toLowerCase() !== s.name.toLowerCase());
  const { pages } = usePages(meta, false);
  const problem = flowProblems(meta, s.name, new Map([...pages].map(([n, p]) => [n, p?.presentation.meta]))).find((p) => p.groupId === g.id);
  const known = entries.some((e) => e.name.toLowerCase() === page.name.toLowerCase());
  return (
    <section className="editor page-editor" data-testid="editor-panel" aria-label="Page group details" style={{ ["--gc" as string]: colorOf(g, i) }}>
      <header className="ed-head">
        <span className="ed-dot" style={{ background: colorOf(g, i) }} aria-hidden="true" />
        <div className="ed-title">
          <span className="ed-kicker">Page group {i + 1} of {meta.groups.length}</span>
          <input className="ed-name" aria-label={`Name of group ${i + 1}`} placeholder={page.name} value={g.name} onChange={(e) => s.editGroup(g.id, { name: e.target.value })} />
        </div>
        <div className="ed-tools">
          <button className="danger" aria-label={`Delete group ${i + 1}`} onClick={() => s.removeGroup(g.id)}>Delete</button>
        </div>
      </header>
      <div className="ed-body">
        <section className="ed-card ed-narration">
          <h2 className="ed-h">Narration</h2>
          <p className="ed-sub">What you will say when this page comes in. The page's own groups have their own narration.</p>
          <textarea aria-label={`Narration for ${displayName(g, i)}`} placeholder="What will you say as the page changes?" value={g.notes} onChange={(e) => s.editGroup(g.id, { notes: e.target.value })} />
        </section>
        <div className="ed-side">
          <section className="ed-card">
            <h2 className="ed-h">Page</h2>
            <p className="ed-sub">The presentation shown at this step. The page on screen goes out as set on that page (Transition out).</p>
            <label className="ed-field">
              Page{" "}
              <select aria-label="Page" value={page.name} onChange={(e) => s.editPage(g.id, { name: e.target.value })}>
                {!known && <option value={page.name}>{page.name} (not found)</option>}
                {entries.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
              </select>
            </label>
            <label className="ed-field">
              Transition in{" "}
              <select aria-label="Page effect" value={page.effect} onChange={(e) => s.editPage(g.id, { effect: e.target.value as "fade" })}>
                <option value="fade">Fade in</option>
              </select>
            </label>
            <label className="ed-field">
              Seconds{" "}
              <input
                type="number" aria-label="Page change seconds" min={MIN_PAGE_FADE} max={MAX_PAGE_FADE} step={0.1}
                value={page.duration ?? DEFAULT_PAGE_FADE}
                onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) s.editPage(g.id, { duration: v }); }}
              />
            </label>
            <p className="ed-sub">When the flow moves on from this page, it can fade away, shrink into a thumbnail that you can bring back up while presenting, or the camera can fly to the next page (1.2 seconds unless you set Seconds, which belongs to the page group the flight goes to).</p>
            <TransitionOutForm what="this page" value={page.out} onChange={(out) => s.editPage(g.id, { out })} />
            <p className="ed-sub">Ignored when the reveal style is Instant.</p>
            {problem && <p className="ed-alert bad" role="alert" data-testid="page-problem">⚠ {describeProblem(problem)}</p>}
          </section>
        </div>
      </div>
    </section>
  );
}
