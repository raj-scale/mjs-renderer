import { allProps } from "../model/tree";
import type { Meta } from "../model/presentation";
import { PropPreview, UNASSIGNED, startDrag } from "./GroupTree";
import { propKindWord, propName } from "./propText";
import { useSetup } from "./useSetup";

/**
 * The props that belong to no group (Phase 32 follow-up). They are on screen from the start, so they appear nowhere in the group
 * tree; this tray lists them so they can be dragged onto a group or a prop group, which makes them appear with that step. The
 * tray is also where a prop is dropped to take it out of its group again. The select in the Props tab does the same without a drag.
 */
export function UnassignedProps({ meta, thumbs }: { meta: Meta; thumbs: Readonly<Record<string, string>> }) {
  const s = useSetup();
  const props = meta.props ?? [];
  if (props.length === 0) return null;
  const owned = new Set(meta.groups.flatMap((g) => allProps(g)));
  const free = props.filter((p) => !owned.has(p.id));
  return (
    <section className="unassigned" data-testid="unassigned-props" data-node-id={UNASSIGNED} aria-label="Props with no group">
      <h2>Props with no group{free.length ? ` (${free.length})` : ""}</h2>
      <p className="hint">Always on screen. Drag one onto a group or a prop group to show it with that step; drop a prop here to take it out of its group.</p>
      <ul className="unassigned-list">
        {free.map((p) => (
          <li
            key={p.id}
            className={`unassigned-row${s.selectedProp === p.id ? " on" : ""}`}
            data-testid={`free-prop-${p.id}`}
            aria-label={`${propKindWord(p)} ${propName(p)}, in no group`}
            onMouseDown={(ev) => startDrag({ t: "prop", id: p.id }, ev, useSetup.getState())}
            onClick={() => s.selectProp(p.id)}
          >
            <PropPreview p={p} thumbs={thumbs} />
            <span>{propName(p, 28)}</span>
          </li>
        ))}
        {free.length === 0 && <li className="none">Every prop is in a group.</li>}
      </ul>
    </section>
  );
}
