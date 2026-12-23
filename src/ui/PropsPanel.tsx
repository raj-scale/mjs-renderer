import { useEffect, useRef } from "react";
import { propKindWord, propName } from "./propText";
import { MAX_HAND_TEXT, MAX_PROP_TEXT, MAX_PROPS, PIN_CORNERS, type PinCorner, type Prop } from "../model/effects";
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
  /** Opens the shared image folder (Phase 51). */
  onPickShared?(): void;
  /** Problems adding images, shown until the next add. */
  message: string | null;
  /** Bumped when a double-click on a text prop asks to edit its text. */
  focusText: number;
  /** Shows the step of the prop's group and plays how it appears. */
  onPreview(id: string): void;
}

const CORNER_NAMES: Record<PinCorner, string> = { tl: "Top left", tr: "Top right", bl: "Bottom left", br: "Bottom right" };

const label = (p: Prop) => `${propKindWord(p)}: ${propName(p, 28)}`;

/** The props of the presentation: add text or an image, pick one to edit its fields, delete it. Moving and resizing is on the canvas. */
export function PropsPanel({ meta, box, onAddImages, onPickShared, message, focusText, onPreview }: Props) {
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
  const addBox = () => {
    const w = box?.w ?? 400, h = box?.h ?? 300;
    s.addProp({ id: newPropId(), kind: "shape", form: "rect", x: Math.round((box?.x ?? 0) + w * 0.1), y: Math.round((box?.y ?? 0) + h * 0.1), w: Math.round(w * 0.3), h: Math.round(h * 0.2), fill: "#e5e7eb", radius: Math.round(w / 60), alt: "" });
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
        <button onClick={addBox} disabled={props.length >= MAX_PROPS} data-testid="add-box" title="A filled box, such as a card or a band behind text">Add box</button>
        <button onClick={addHand} disabled={props.length >= MAX_PROPS} data-testid="add-handwriting" title="Type text and have it written out by hand; the pen draws it when it appears">Add handwriting</button>
        <button onClick={() => s.startSketch()} disabled={props.length >= MAX_PROPS || !!s.sketch} data-testid="add-drawing" title="Draw on the diagram with the mouse; the drawing becomes a prop">Draw</button>
        <button onClick={() => fileInput.current?.click()} disabled={props.length >= MAX_PROPS} data-testid="add-image">Add image…</button>
        {onPickShared && <button onClick={onPickShared} disabled={props.length >= MAX_PROPS} data-testid="add-shared-image" title="Use an image from the shared image folder">Shared image…</button>}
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
              <div className="prop-row">
                <label className="prop-num">
                  wrap width
                  <input type="number" min={1} max={100000} placeholder="none" value={sel.w ?? ""} aria-label="Text wrap width" data-testid="text-width" onChange={(e) => { const n = Number(e.target.value); s.patchProp(sel.id, e.target.value === "" ? { w: undefined, align: undefined } : Number.isFinite(n) && n >= 1 ? { w: n } : {}); }} />
                </label>
                <label className="prop-num">
                  align
                  <select aria-label="Text alignment" data-testid="text-align" disabled={!sel.w} value={sel.align ?? "left"} onChange={(e) => s.patchProp(sel.id, { align: e.target.value === "left" ? undefined : e.target.value })}>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
              </div>
            </>
          ) : sel.kind === "shape" ? (
            <>
              <div className="prop-row">
                <label className="prop-num">
                  shape
                  <select aria-label="Shape form" value={sel.form} onChange={(e) => s.patchProp(sel.id, { form: e.target.value })}>
                    <option value="rect">Box</option>
                    <option value="ellipse">Circle</option>
                    <option value="triangle">Triangle</option>
                    <option value="diamond">Diamond</option>
                    <option value="chevron">Chevron</option>
                    {sel.form === "polygon" && <option value="polygon">Polygon</option>}
                  </select>
                </label>
                <label className="prop-num">
                  fill
                  <input type="color" aria-label="Shape fill" value={sel.fill} onChange={(e) => s.patchProp(sel.id, { fill: e.target.value })} />
                </label>
                {sel.form === "rect" && num(sel.id, "corner", sel.radius ?? 0, 0, 1e4)}
              </div>
              <div className="prop-row">
                <label className="prop-num">
                  <input type="checkbox" checked={!!sel.stroke} aria-label="Shape outline" onChange={(e) => s.patchProp(sel.id, { stroke: e.target.checked ? "#111827" : undefined, strokeWidth: undefined })} /> outline
                </label>
                {sel.stroke && <input type="color" aria-label="Shape outline color" value={sel.stroke} onChange={(e) => s.patchProp(sel.id, { stroke: e.target.value })} />}
                <label className="prop-num">
                  <input type="checkbox" checked={!!sel.shadow} aria-label="Shape shadow" onChange={(e) => s.patchProp(sel.id, { shadow: e.target.checked ? { dx: 12, dy: 12, color: "#9ca3af" } : undefined })} /> shadow
                </label>
                {sel.shadow && <input type="color" aria-label="Shape shadow color" value={sel.shadow.color} onChange={(e) => s.patchProp(sel.id, { shadow: { ...sel.shadow!, color: e.target.value } })} />}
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
          ) : sel.kind === "drawing" ? (
            <>
              <div className="prop-row">
                <label className="prop-num">
                  <input type="checkbox" checked={!!sel.arrow} aria-label="Line arrowhead" onChange={(e) => s.patchProp(sel.id, { arrow: e.target.checked || undefined })} /> arrowhead
                </label>
                <label className="prop-num">
                  <input type="checkbox" checked={!!sel.smooth} aria-label="Curved line" onChange={(e) => s.patchProp(sel.id, { smooth: e.target.checked || undefined })} /> curved
                </label>
                <label className="prop-num">
                  <select aria-label="Line style" value={sel.dash ? (sel.dash[0] < 1 ? "dotted" : "dashed") : "solid"} onChange={(e) => s.patchProp(sel.id, { dash: e.target.value === "dotted" ? [0.1, 9] : e.target.value === "dashed" ? [12, 8] : undefined })}>
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </label>
              </div>
              <label>
                Description (read by screen readers)
                <input maxLength={200} value={sel.alt} aria-label="Prop description" onChange={(e) => s.patchProp(sel.id, { alt: e.target.value })} />
              </label>
            </>
          ) : (
            <label>
              Description (read by screen readers)
              <input maxLength={200} value={sel.alt} aria-label="Prop description" onChange={(e) => s.patchProp(sel.id, { alt: e.target.value })} />
            </label>
          )}
          {(sel.kind === "text" || sel.kind === "image") && (
            <div className="pin-form" data-testid="pin-form">
              <label>
                Pin to screen (Group 0)
                <select
                  aria-label="Pin to screen corner"
                  data-testid="pin-corner"
                  value={sel.pin?.corner ?? ""}
                  onChange={(e) => {
                    const corner = e.target.value as PinCorner | "";
                    s.patchProp(sel.id, { pin: corner ? { corner, inset: sel.pin?.inset ?? 1.5, size: sel.pin?.size ?? (sel.kind === "image" ? 8 : 2) } : undefined });
                  }}
                >
                  <option value="">Not pinned (part of the diagram)</option>
                  {PIN_CORNERS.map((c) => <option key={c} value={c}>{CORNER_NAMES[c]}</option>)}
                </select>
              </label>
              {sel.pin && (
                <>
                  <p className="hint">Stays in that corner of the window at every step, whatever the pan and zoom. Sizes are percent of the window's width.</p>
                  <div className="prop-row">
                    <label className="prop-num">
                      {sel.kind === "image" ? "width %" : "size %"}
                      <input type="number" aria-label="Pinned size" min={0.5} max={100} step="0.5" value={sel.pin.size} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0.5 && n <= 100) s.patchProp(sel.id, { pin: { ...sel.pin!, size: n } }); }} />
                    </label>
                    <label className="prop-num">
                      across %
                      <input type="number" aria-label="Pinned shift across" min={0} max={100} step="0.5" value={sel.pin.dx ?? 0} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 100) s.patchProp(sel.id, { pin: { ...sel.pin!, dx: n || undefined } }); }} />
                    </label>
                    <label className="prop-num">
                      down %
                      <input type="number" aria-label="Pinned shift down" min={0} max={100} step="0.5" value={sel.pin.dy ?? 0} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 100) s.patchProp(sel.id, { pin: { ...sel.pin!, dy: n || undefined } }); }} />
                    </label>
                    <label className="prop-num">
                      inset %
                      <input type="number" aria-label="Pinned inset" min={0} max={50} step="0.5" value={sel.pin.inset} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 50) s.patchProp(sel.id, { pin: { ...sel.pin!, inset: n } }); }} />
                    </label>
                  </div>
                </>
              )}
            </div>
          )}
          {!((sel.kind === "text" || sel.kind === "image") && sel.pin) && (
            <>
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
            </>
          )}
          {sel.kind === "drawing" && !sel.hand && <button onClick={() => s.startSketch(sel.id)} disabled={!!s.sketch} data-testid="add-strokes" title="Draw more on this drawing">Add strokes</button>}
          <button className="danger" data-testid="delete-prop" onClick={() => s.deleteProp(sel.id)}>Delete this {propKindWord(sel).toLowerCase()}</button>
        </div>
      )}
    </div>
  );
}
