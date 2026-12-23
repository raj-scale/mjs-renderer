import { DEFAULT_PEN_SPEED, MAX_SECONDS, PEN_LEVELS, drawingLength, makesPropAppear, penLevelOf, penSpeedOf, penTime, stylesFor, type Direction, type Effect, type Prop, type Reveal, type RevealStyle } from "../model/effects";
import { propName } from "./propText";
import type { Meta } from "../model/presentation";
import { findNode, locate } from "../model/tree";
import { useSetup } from "./useSetup";

const STYLE_LABEL: Record<RevealStyle, string> = { instant: "Appears with its group", fade: "Fade in", pop: "Pop up", slide: "Slide in", pen: "Pen drawing", type: "Type out" };
const FROM_EFFECT: Partial<Record<Effect["type"], RevealStyle>> = { show: "fade", pop: "pop", slide: "slide", draw: "pen", type: "type" };

/**
 * How the selected prop appears when its group is reached (Phase 34): a style, and the settings that style has. Older files (and
 * files edited by hand) may instead have an explicit appearing effect on the owning group; it is shown here as the style it is,
 * and changing anything here replaces it, so one prop never has two ways of appearing.
 */
export function RevealForm({ meta, prop, onPreview, scope = "props" }: { meta: Meta; prop: Prop; onPreview(id: string): void; scope?: "props" | "group" }) {
  const s = useSetup();
  const owner = locate(meta, { t: "prop", id: prop.id }).owner;
  const ownerNode = owner ? findNode(meta, owner[owner.length - 1])?.node : null;
  const legacy = ownerNode?.effects?.find((e) => e.target === prop.id && makesPropAppear(e));
  const legacyStyle = legacy ? FROM_EFFECT[legacy.type] : undefined;
  const current: Reveal =
    prop.reveal ??
    (legacy && legacyStyle
      ? { style: legacyStyle, timing: legacy.timing, delay: legacy.delay, duration: legacy.duration, ...(legacy.trigger === "click" ? { trigger: "click" as const } : {}), ...(legacy.showPen === false ? { showPen: false } : {}), ...(legacy.dir ? { dir: legacy.dir } : {}) }
      : { style: "instant" });
  // In the group editor there is one form per prop, so every control names its prop; in the Props tab there is just one
  const who = scope === "group" ? `${propName(prop, 20)}: ` : "";
  const label = (props: string, group: string) => (scope === "group" ? `${who}${group}` : props);
  const tid = (name: string) => (scope === "group" ? `group-${name}-${prop.id}` : name);
  const set = (patch: Partial<Reveal>) => {
    const next: Reveal = { ...current, ...patch };
    const clean: Reveal = { style: next.style };
    if (next.style !== "instant") {
      if (next.timing === "after") clean.timing = "after";
      if (next.delay) clean.delay = next.delay;
      if (next.style === "pen" && next.speed) clean.speed = next.speed; // the pen's time follows from its speed
      else if (next.duration) clean.duration = next.duration;
      if (next.trigger === "click") clean.trigger = "click";
      if (next.style === "pen" && next.showPen === false) clean.showPen = false;
      if (next.style === "slide" && next.dir && next.dir !== "left") clean.dir = next.dir;
    }
    s.setReveal(prop.id, clean.style === "instant" ? null : clean);
  };
  const changeStyle = (style: RevealStyle) => set({ style, duration: undefined, speed: style === "pen" ? current.speed ?? DEFAULT_PEN_SPEED : undefined });
  // the pen's speed as a level of the slider: its own speed, else worked out from an older duration, else the default
  const penSpeed = prop.kind === "drawing" ? current.speed ?? (current.duration ? Math.max(5, drawingLength(prop) / current.duration) : DEFAULT_PEN_SPEED) : DEFAULT_PEN_SPEED;
  const num = (text: string, field: "delay" | "duration", min: number) => (
    <label className="fx-num">
      {text}
      <input type="number" min={min} max={MAX_SECONDS} step={0.1} value={current[field] ?? (field === "delay" ? 0 : "")} placeholder={field === "duration" ? "auto" : undefined} aria-label={label(`Reveal ${field === "delay" ? "delay" : "duration"} in seconds`, `${field === "delay" ? "delay" : "duration"} in seconds`)} onChange={(e) => e.target.value !== "" && set({ [field]: Math.min(MAX_SECONDS, Math.max(min, Number(e.target.value))) })} /> s
    </label>
  );
  const ungrouped = !owner;
  return (
    <fieldset className={`reveal-form${scope === "group" ? " in-group" : ""}`} data-testid={tid("reveal-form")} disabled={ungrouped}>
      <legend>{scope === "group" ? propName(prop, 28) : "Reveal style"}</legend>
      <label>
        How it appears
        <select aria-label={label("Reveal style", "reveal style")} data-testid={tid("reveal-style")} value={current.style} onChange={(e) => changeStyle(e.target.value as RevealStyle)}>
          {stylesFor(prop.kind).map((st) => <option key={st} value={st}>{STYLE_LABEL[st]}</option>)}
        </select>
      </label>
      {ungrouped && <p className="hint">This prop belongs to no group, so it is always on screen. Put it in a group to give it a reveal style.</p>}
      {legacy && !prop.reveal && <p className="hint" data-testid={tid("reveal-legacy")}>Set by an effect on its group. Changing it here replaces that effect.</p>}
      {!ungrouped && current.style !== "instant" && (
        <div className="prop-row">
          <label className="fx-num">
            starts
            <select aria-label={label("Reveal starts", "starts")} value={current.timing ?? "with"} onChange={(e) => set({ timing: e.target.value as "with" | "after" })}>
              <option value="with">with the group</option>
              <option value="after">after the group</option>
            </select>
          </label>
          {num("delay", "delay", 0)}
          {current.style === "pen" && prop.kind === "drawing" ? (
            <label className="reveal-speed">
              speed
              <span aria-hidden="true">slow</span>
              <input type="range" min={1} max={PEN_LEVELS} step={1} value={penLevelOf(penSpeed)} aria-label={label("Pen speed", "pen speed")} data-testid={tid("reveal-speed")} onChange={(e) => set({ speed: penSpeedOf(Number(e.target.value)), duration: undefined })} />
              <span aria-hidden="true">fast</span>
              <output data-testid={tid("reveal-time")} aria-label={label("Pen drawing time", "pen drawing time")}>about {penTime(prop, penSpeed)} s</output>
            </label>
          ) : (
            num("takes", "duration", 0.05)
          )}
          <label className="check plain">
            <input type="checkbox" aria-label={label("Reveal waits for a click", "waits for a click")} checked={current.trigger === "click"} onChange={(e) => set({ trigger: e.target.checked ? "click" : undefined })} />
            wait for a click
          </label>
          {current.style === "slide" && (
            <label className="fx-num">
              from
              <select aria-label={label("Slide in from", "slides in from")} data-testid={tid("reveal-dir")} value={current.dir ?? "left"} onChange={(e) => set({ dir: e.target.value as Direction })}>
                <option value="left">the left</option>
                <option value="right">the right</option>
                <option value="top">above</option>
                <option value="bottom">below</option>
              </select>
            </label>
          )}
          {current.style === "pen" && (
            <label className="check plain">
              <input type="checkbox" aria-label={label("Reveal shows a pen", "shows a pen")} checked={current.showPen !== false} onChange={(e) => set({ showPen: e.target.checked })} />
              show pen
            </label>
          )}
          <button type="button" className="small" onClick={() => onPreview(prop.id)} data-testid={tid("reveal-preview")} title="Show this prop's step and play how it appears">▶ Preview</button>
        </div>
      )}
    </fieldset>
  );
}
