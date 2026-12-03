import { useEffect, useRef } from "react";
import { propKindWord, propName } from "./propText";
import { MAX_HAND_TEXT, MAX_PROP_TEXT, MAX_PROPS, type Prop } from "../model/effects";
import { newPropId, type Meta } from "../model/presentation";
import { accepts, locate, numbering, type Container } from "../model/tree";
import { UNASSIGNED, startDrag } from "./GroupTree";
import { RevealForm } from "./RevealForm";
import { useSetup } from "./useSetup";

interface Props {
  meta: Meta;
  /** The diagram's own area, for placing a new prop in its middle. */
  box: { x: number; y: number; w: number; h: number } | null;
  /** Adds image files at a point (the middle of the diagram when absent). */
  onAddImages(files: File[], at?: { x: number; y: number }): void;
  /** Problems adding images, shown until the next add. */
  message: string | null;
  /** Bumped when a double-click on a text prop asks to edit its text. */
  focusText: number;
  /** Shows the step of the prop's group and plays how it appears. */
  onPreview(id: string): void;
}

const label = (p: Prop) => `${propKindWord(p)}: ${propName(p, 28)}`;

/** The props of the presentation: add text or an image, pick one to edit its fields, delete it. Moving and resizing is on the canvas. */
export function PropsPanel({ meta, box, onAddImages, message, focusText, onPreview }: Props) {
  const s = useSetup();
  const props = meta.props ?? [];
  const sel = props.find((p) => p.id === s.selectedProp);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusText > 0) textBox.current?.focus();
  }, [focusText]);

  const addHand = () => {
    const w = box?.w ?? 400, h = box?.h ?? 300;
    s.addHandwriting({ x: Math.round((box?.x ?? 0) + w * 0.1), y: Math.round((box?.y ?? 0) + h * 0.1) }, Math.max(8, Math.round(w / 30)));
  };
  const addText = () => {
    const w = box?.w ?? 400, h = box?.h ?? 300;
    s.addProp({ id: newPropId(), kind: "text", text: "New text", x: Math.round((box?.x ?? 0) + w * 0.1), y: Math.round((box?.y ?? 0) + h * 0.1), fontSize: Math.max(12, Math.round(w / 18)), color: "#111827" });
  };
  // where a prop can live: a group, or a prop group inside one (an element group does not take props)
  const homes: { id: string; label: string; depth: number }[] = [];
  {
    const nums = numbering(meta).nodes;
    const walk = (n: Container, num: string, depth: number) => {
      if (accepts(n, { t: "prop", id: "" })) homes.push({ id: n.id, depth, label: `${num}  ${n.name?.trim() || (n.kind ? "Prop group" : `Group ${num}`)}` });
      n.children?.forEach((c) => walk(c, nums.get(c.id) ?? num, depth + 1));
    };
    meta.groups.forEach((g, i) => walk(g, String(i + 1), 0));
  }
  const owner = sel ? locate(meta, { t: "prop", id: sel.id }).owner : null;
  const ownerId = owner ? owner[owner.length - 1] : "";
  const num = (id: string, field: string, value: number, min: number, max: number) => (
    <label className="prop-num">
      {field}
      <input type="number" aria-label={`Prop ${field}`} value={Number.isFinite(value) ? value : 0} min={min} max={max} step="any" onChange={(e) => e.target.value !== "" && s.patchProp(id, { [field === "size" ? "fontSize" : field]: Math.min(max, Math.max(min, Number(e.target.value))) })} />
    </label>
  );

  return (
    <div className="props-panel" data-testid="props-panel">
      <h2>Props</h2>
      <p className="hint">Text, images and drawings on the canvas. <b>Draw</b> lets you sketch on the diagram with the mouse. Drag one to move it, drag a corner of the selected one to resize. Drop an image file on the diagram to add it. Arrow keys nudge, Delete removes. An effect on a group decides when a prop appears.</p>
      <div className="create">
        <button className="primary" onClick={addText} disabled={props.length >= MAX_PROPS} data-testid="add-text">Add text</button>
        <button onClick={addHand} disabled={props.length >= MAX_PROPS} data-testid="add-handwriting" title="Type text and have it written out by hand; the pen draws it when it appears">Add handwriting</button>
        <button onClick={() => s.startSketch()} disabled={props.length >= MAX_PROPS || !!s.sketch} data-testid="add-drawing" title="Draw on the diagram with the mouse; the drawing becomes a prop">Draw</button>
        <button onClick={() => fileInput.current?.click()} disabled={props.length >= MAX_PROPS} data-testid="add-image">Add image…</button>
        <input ref={fileInput} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp" data-testid="image-file" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onAddImages(f); }} />
      </div>
      {message && <div className="error" role="alert" data-testid="prop-message">{message}</div>}

      {props.length === 0 && <p className="hint">No props yet.</p>}
      <ul className="prop-list">
        {props.map((p) => (
          <li key={p.id} onMouseDown={(ev) => startDrag({ t: "prop", id: p.id }, ev, useSetup.getState(), true)}>
            <button className={p.id === s.selectedProp ? "on" : ""} aria-pressed={p.id === s.selectedProp} data-testid={`prop-item-${p.id}`} onClick={() => s.selectProp(p.id === s.selectedProp ? null : p.id)}>{label(p)}</button>
          </li>
        ))}
      </ul>

      {props.length > 0 && (
        <div className="prop-homes" data-testid="prop-homes" aria-label="Where a prop shows">
          <p className="hint">Drag a prop from the list, or from the canvas, onto a group or a prop group to show it with that step.</p>
          <ul>
            <li className="prop-home" data-node-id={UNASSIGNED} data-testid="home-none">No group (always on screen)</li>
            {homes.map((h) => <li key={h.id} className="prop-home" data-node-id={h.id} data-testid={`home-${h.id}`} style={{ marginLeft: h.depth * 14 }}>{h.label}</li>)}
          </ul>
        </div>
      )}

      {sel && (
        <div className="prop-form" data-testid="prop-form">
          {sel.kind === "text" ? (
            <>
              <label>
                Text
                <textarea ref={textBox} rows={3} maxLength={MAX_PROP_TEXT} value={sel.text} aria-label="Prop text" data-testid="prop-text" onChange={(e) => s.patchProp(sel.id, { text: e.target.value })} />
              </label>
              <div className="prop-row">
                {num(sel.id, "size", sel.fontSize, 4, 500)}
                <label className="prop-num">
                  color
                  <input type="color" aria-label="Prop color" value={sel.color} onChange={(e) => s.patchProp(sel.id, { color: e.target.value })} />
                </label>
                <label className="prop-num">
                  <input type="checkbox" checked={!!sel.bold} onChange={(e) => s.patchProp(sel.id, { bold: e.target.checked || undefined })} /> bold
                </label>
              </div>
            </>
          ) : sel.kind === "drawing" && sel.hand ? (
            <>
              <label>
                Text to write by hand
                <textarea rows={2} maxLength={MAX_HAND_TEXT} value={sel.hand.text} aria-label="Handwriting text" data-testid="hand-text" onChange={(e) => s.patchHand(sel.id, { text: e.target.value })} />
              </label>
              <div className="prop-row">
                <label className="prop-num">
                  size
                  <input type="number" min={4} max={500} value={sel.hand.size} aria-label="Handwriting size" data-testid="hand-size" onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 4) s.patchHand(sel.id, { size: n }); }} />
                </label>
                <label className="prop-num">
                  style
                  <select aria-label="Handwriting style" data-testid="hand-font" value={sel.hand.font} onChange={(e) => s.patchHand(sel.id, { font: e.target.value as "cursive" | "print" })}>
                    <option value="cursive">Cursive</option>
                    <option value="print">Print</option>
                  </select>
                </label>
                <label className="prop-num">
                  color
                  <input type="color" aria-label="Handwriting color" value={sel.strokes[0]?.color ?? "#111827"} onChange={(e) => s.patchHand(sel.id, { color: e.target.value })} />
                </label>
              </div>
            </>
          ) : (
            <label>
              Description (read by screen readers)
              <input maxLength={200} value={sel.alt} aria-label="Prop description" onChange={(e) => s.patchProp(sel.id, { alt: e.target.value })} />
            </label>
          )}
          <label>
            Shows with
            <select aria-label="Prop group membership" data-testid="prop-home" value={ownerId} onChange={(e) => (e.target.value ? s.moveItem({ t: "prop", id: sel.id }, e.target.value) : s.unassignProp(sel.id))}>
              <option value="">No group (always on screen)</option>
              {homes.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
          </label>
          <RevealForm meta={meta} prop={sel} onPreview={onPreview} />
          <div className="prop-row">
            {num(sel.id, "x", sel.x, -1e5, 1e5)}
            {num(sel.id, "y", sel.y, -1e5, 1e5)}
            {sel.kind !== "text" && <>{num(sel.id, "w", sel.w, 1, 1e5)}{num(sel.id, "h", sel.h, 1, 1e5)}</>}
          </div>
          {sel.kind === "drawing" && !sel.hand && <button onClick={() => s.startSketch(sel.id)} disabled={!!s.sketch} data-testid="add-strokes" title="Draw more on this drawing">Add strokes</button>}
          <button className="danger" data-testid="delete-prop" onClick={() => s.deleteProp(sel.id)}>Delete this {propKindWord(sel).toLowerCase()}</button>
        </div>
      )}
    </div>
  );
}
