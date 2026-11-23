import { useState } from "react";
import { MAX_WIDTH, MIN_WIDTH, PEN_COLORS, clampWidth, isValidColor, type PenSettings, type Tool } from "../model/drawing";
import { Modal } from "./Modal";

const TOOLS: { tool: Tool; label: string; key: string; hint: string }[] = [
  { tool: "hand", label: "Hand", key: "H", hint: "Drag to pan" },
  { tool: "pen", label: "Pen", key: "P", hint: "Drag to draw" },
  { tool: "eraser", label: "Eraser", key: "E", hint: "Drag over a drawing to erase it" },
];

interface Props {
  pen: PenSettings;
  onChange(p: PenSettings): void;
  onClear(): void;
}

/** Choose the tool, color and point width for drawing on the presentation window, and erase or clear. */
export function PenControls({ pen, onChange, onClear }: Props) {
  const [confirming, setConfirming] = useState(false);
  const set = (patch: Partial<PenSettings>) => onChange({ ...pen, ...patch });
  const custom = !PEN_COLORS.includes(pen.color);

  return (
    <div className="pen" data-testid="pen-controls">
      <h2>Drawing</h2>
      <div role="radiogroup" aria-label="Drawing tool" className="pen-row">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            role="radio"
            aria-checked={pen.tool === t.tool}
            className={pen.tool === t.tool ? "on" : ""}
            title={`${t.hint} (${t.key})`}
            onClick={() => set({ tool: t.tool })}
          >
            {t.label} <kbd>{t.key}</kbd>
          </button>
        ))}
      </div>

      <div role="radiogroup" aria-label="Pen color" className="pen-row swatches">
        {PEN_COLORS.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={pen.color === c}
            aria-label={`Color ${c}`}
            className={`swatch${pen.color === c ? " on" : ""}`}
            style={{ background: c }}
            onClick={() => set({ color: c, tool: pen.tool === "hand" ? "pen" : pen.tool })}
          />
        ))}
        <label className={`swatch custom${custom ? " on" : ""}`} title="Custom color">
          <span className="sr-only">Custom pen color</span>
          <input type="color" value={pen.color} onChange={(e) => isValidColor(e.target.value) && set({ color: e.target.value, tool: pen.tool === "hand" ? "pen" : pen.tool })} />
        </label>
      </div>

      <label className="pen-width">
        Point width: <strong data-testid="pen-width-value">{pen.width}</strong> pt
        <input
          type="range"
          min={MIN_WIDTH}
          max={MAX_WIDTH}
          value={pen.width}
          aria-label="Pen point width"
          onChange={(e) => set({ width: clampWidth(Number(e.target.value)) })}
        />
      </label>
      <svg className="pen-preview" width="100%" height="28" aria-hidden="true">
        <line x1="14" y1="14" x2="86%" y2="14" stroke={pen.color} strokeWidth={pen.width} strokeLinecap="round" />
      </svg>

      <button className="danger" onClick={() => setConfirming(true)}>Clear all drawings</button>
      <p className="hint">Hold <kbd>Alt</kbd> while dragging in the presentation window to pan with the pen on.</p>

      {confirming && (
        <Modal title="Clear all drawings?" onClose={() => setConfirming(false)}>
          <p>This removes every pen stroke from the presentation window.</p>
          <div className="buttons">
            <button onClick={() => setConfirming(false)}>Cancel</button>
            <button
              className="danger"
              onClick={() => {
                onClear();
                setConfirming(false);
              }}
            >
              Clear all
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
