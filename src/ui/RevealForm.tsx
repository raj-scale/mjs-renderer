import { MAX_SECONDS, makesPropAppear, stylesFor, type Effect, type Prop, type Reveal, type RevealStyle } from "../model/effects";
import { penSeconds } from "../model/drawingProp";
import type { Meta } from "../model/presentation";
import { findNode, locate } from "../model/tree";
import { useSetup } from "./useSetup";

const STYLE_LABEL: Record<RevealStyle, string> = { instant: "Appears with its group", fade: "Fade in", pop: "Pop up", pen: "Pen drawing", type: "Type out" };
const FROM_EFFECT: Partial<Record<Effect["type"], RevealStyle>> = { show: "fade", pop: "pop", draw: "pen", type: "type" };

/**
 * How the selected prop appears when its group is reached (Phase 34): a style, and the settings that style has. Older files (and
 * files edited by hand) may instead have an explicit appearing effect on the owning group; it is shown here as the style it is,
 * and changing anything here replaces it, so one prop never has two ways of appearing.
 */
export function RevealForm({ meta, prop, onPreview }: { meta: Meta; prop: Prop; onPreview(id: string): void }) {
  const s = useSetup();
  const owner = locate(meta, { t: "prop", id: prop.id }).owner;
  const ownerNode = owner ? findNode(meta, owner[owner.length - 1])?.node : null;
  const legacy = ownerNode?.effects?.find((e) => e.target === prop.id && makesPropAppear(e));
  const legacyStyle = legacy ? FROM_EFFECT[legacy.type] : undefined;
  const current: Reveal =
    prop.reveal ??
    (legacy && legacyStyle
      ? { style: legacyStyle, timing: legacy.timing, delay: legacy.delay, duration: legacy.duration, ...(legacy.trigger === "click" ? { trigger: "click" as const } : {}), ...(legacy.showPen === false ? { showPen: false } : {}) }
      : { style: "instant" });
  const set = (patch: Partial<Reveal>) => {
    const next: Reveal = { ...current, ...patch };
    const clean: Reveal = { style: next.style };
    if (next.style !== "instant") {
      if (next.timing === "after") clean.timing = "after";
      if (next.delay) clean.delay = next.delay;
      if (next.duration) clean.duration = next.duration;
      if (next.trigger === "click") clean.trigger = "click";
      if (next.style === "pen" && next.showPen === false) clean.showPen = false;
    }
    s.setReveal(prop.id, clean.style === "instant" ? null : clean);
  };
  const changeStyle = (style: RevealStyle) => set({ style, duration: style === "pen" && prop.kind === "drawing" ? penSeconds(prop) : undefined });
  const num = (label: string, field: "delay" | "duration", min: number) => (
    <label className="fx-num">
      {label}
      <input type="number" min={min} max={MAX_SECONDS} step={0.1} value={current[field] ?? (field === "delay" ? 0 : "")} placeholder={field === "duration" ? "auto" : undefined} aria-label={`Reveal ${field === "delay" ? "delay" : "duration"} in seconds`} onChange={(e) => e.target.value !== "" && set({ [field]: Math.min(MAX_SECONDS, Math.max(min, Number(e.target.value))) })} /> s
    </label>
  );
  const ungrouped = !owner;
  return (
    <fieldset className="reveal-form" data-testid="reveal-form" disabled={ungrouped}>
      <legend>Reveal style</legend>
      <label>
        How it appears
        <select aria-label="Reveal style" data-testid="reveal-style" value={current.style} onChange={(e) => changeStyle(e.target.value as RevealStyle)}>
          {stylesFor(prop.kind).map((st) => <option key={st} value={st}>{STYLE_LABEL[st]}</option>)}
        </select>
      </label>
      {ungrouped && <p className="hint">This prop belongs to no group, so it is always on screen. Put it in a group to give it a reveal style.</p>}
      {legacy && !prop.reveal && <p className="hint" data-testid="reveal-legacy">Set by an effect on its group. Changing it here replaces that effect.</p>}
      {!ungrouped && current.style !== "instant" && (
        <div className="prop-row">
          <label className="fx-num">
            starts
            <select aria-label="Reveal starts" value={current.timing ?? "with"} onChange={(e) => set({ timing: e.target.value as "with" | "after" })}>
              <option value="with">with the group</option>
              <option value="after">after the group</option>
            </select>
          </label>
          {num("delay", "delay", 0)}
          {num("takes", "duration", 0.05)}
          <label className="check plain">
            <input type="checkbox" aria-label="Reveal waits for a click" checked={current.trigger === "click"} onChange={(e) => set({ trigger: e.target.checked ? "click" : undefined })} />
            wait for a click
          </label>
          {current.style === "pen" && (
            <label className="check plain">
              <input type="checkbox" aria-label="Reveal shows a pen" checked={current.showPen !== false} onChange={(e) => set({ showPen: e.target.checked })} />
              show pen
            </label>
          )}
          <button type="button" className="small" onClick={() => onPreview(prop.id)} data-testid="reveal-preview" title="Show this prop's step and play how it appears">▶ Preview</button>
        </div>
      )}
    </fieldset>
  );
}
