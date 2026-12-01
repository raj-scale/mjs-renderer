import { useEffect, useRef } from "react";
import { MAX_PROP_TEXT, MAX_PROPS, type Prop } from "../model/effects";
import { newPropId, type Meta } from "../model/presentation";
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
}

const label = (p: Prop) => (p.kind === "text" ? `Text: ${p.text.split("\n")[0].slice(0, 28) || "(empty)"}` : `Image: ${p.asset}`);

/** The props of the presentation: add text or an image, pick one to edit its fields, delete it. Moving and resizing is on the canvas. */
export function PropsPanel({ meta, box, onAddImages, message, focusText }: Props) {
  const s = useSetup();
  const props = meta.props ?? [];
  const sel = props.find((p) => p.id === s.selectedProp);
  const textBox = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusText > 0) textBox.current?.focus();
  }, [focusText]);

  const addText = () => {
    const w = box?.w ?? 400, h = box?.h ?? 300;
    s.addProp({ id: newPropId(), kind: "text", text: "New text", x: Math.round((box?.x ?? 0) + w * 0.1), y: Math.round((box?.y ?? 0) + h * 0.1), fontSize: Math.max(12, Math.round(w / 18)), color: "#111827" });
  };
  const num = (id: string, field: string, value: number, min: number, max: number) => (
    <label className="prop-num">
      {field}
      <input type="number" aria-label={`Prop ${field}`} value={Number.isFinite(value) ? value : 0} min={min} max={max} step="any" onChange={(e) => e.target.value !== "" && s.patchProp(id, { [field === "size" ? "fontSize" : field]: Math.min(max, Math.max(min, Number(e.target.value))) })} />
    </label>
  );

  return (
    <div className="props-panel" data-testid="props-panel">
      <h2>Props</h2>
      <p className="hint">Text and images on the canvas. Drag one to move it, drag a corner of the selected one to resize. Drop an image file on the diagram to add it. Arrow keys nudge, Delete removes. An effect on a group decides when a prop appears.</p>
      <div className="create">
        <button className="primary" onClick={addText} disabled={props.length >= MAX_PROPS} data-testid="add-text">Add text</button>
        <button onClick={() => fileInput.current?.click()} disabled={props.length >= MAX_PROPS} data-testid="add-image">Add image…</button>
        <input ref={fileInput} type="file" hidden multiple accept="image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp" data-testid="image-file" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onAddImages(f); }} />
      </div>
      {message && <div className="error" role="alert" data-testid="prop-message">{message}</div>}

      {props.length === 0 && <p className="hint">No props yet.</p>}
      <ul className="prop-list">
        {props.map((p) => (
          <li key={p.id}>
            <button className={p.id === s.selectedProp ? "on" : ""} aria-pressed={p.id === s.selectedProp} data-testid={`prop-item-${p.id}`} onClick={() => s.selectProp(p.id === s.selectedProp ? null : p.id)}>{label(p)}</button>
          </li>
        ))}
      </ul>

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
          ) : (
            <label>
              Description (read by screen readers)
              <input maxLength={200} value={sel.alt} aria-label="Prop description" onChange={(e) => s.patchProp(sel.id, { alt: e.target.value })} />
            </label>
          )}
          <div className="prop-row">
            {num(sel.id, "x", sel.x, -1e5, 1e5)}
            {num(sel.id, "y", sel.y, -1e5, 1e5)}
            {sel.kind === "image" && <>{num(sel.id, "w", sel.w, 1, 1e5)}{num(sel.id, "h", sel.h, 1, 1e5)}</>}
          </div>
          <button className="danger" data-testid="delete-prop" onClick={() => s.deleteProp(sel.id)}>Delete this {sel.kind === "text" ? "text" : "image"}</button>
        </div>
      )}
    </div>
  );
}
