import type { DiagramIndex } from "../diagram/elements";
import { BASIC_EFFECT_TYPES, EFFECT_TYPES, MAX_EFFECTS_PER_GROUP, MAX_SECONDS, effectProblems, isElementTarget, type Effect, type EffectType, type Prop } from "../model/effects";
import { newEffectId, type Meta } from "../model/presentation";
import { carriesEffects, type Container } from "../model/tree";
import { describeKey } from "./describe";
import { RevealList } from "./RevealList";
import { penSeconds } from "../model/drawingProp";
import { propKindWord, propName } from "./propText";
import { useSetup } from "./useSetup";

const TYPE_LABEL: Record<EffectType, string> = { type: "Type out", pop: "Pop up", show: "Fade in", hide: "Fade out", draw: "Pen drawing", move: "Move", dim: "Dim", undim: "Undim", settext: "Change words", recolor: "Change colour", pulse: "Pulse ring", scale: "Resize", count: "Count up", camera: "Camera", travel: "Travelling packet", rotate: "Rotate", fill: "Fill", strike: "Strike through", blur: "Blur", spotlight: "Spotlight", slide: "Slide in", encircle: "Circle it", stamp: "Stamp", mark: "Mark text" };
/** What the Effects list adds: fading diagram elements (and props) in and out. How a prop appears is its Reveal style, in the Props tab. */
/** What a motion effect does, in words (they are written in the template, so they are shown here, not edited). */
const motionNote = (e: Effect): string => (e.type === "scale" ? `to ${e.scale ?? 1}x` : e.type === "count" ? `${e.from ?? 0} to ${e.to ?? 0}` : e.type === "camera" ? `${e.scale ?? 1}x` : e.type === "move" ? `by ${e.dx ?? 0}, ${e.dy ?? 0}` : e.type === "settext" ? `to "${e.text ?? ""}"` : e.type === "recolor" ? `to ${e.color ?? ""}` : (e.type === "encircle" || e.type === "stamp" || e.type === "mark") ? ((e.to ?? 1) > 0 ? (e.form ?? (e.type === "encircle" ? "ring" : e.type === "stamp" ? "check" : "marker")) : "removed") : e.type === "rotate" ? `to ${e.to ?? 0}°` : e.type === "fill" ? `to ${Math.round((e.to ?? 0) * 100)}%` : e.type === "blur" ? ((e.to ?? 12) > 0 ? `by ${e.to ?? 12}px` : "sharp") : e.type === "strike" ? ((e.to ?? 1) > 0 ? "line through" : "line removed") : e.type === "spotlight" ? ((e.to ?? 0.7) > 0 ? "darkens the rest" : "off") : e.type === "slide" ? `from the ${e.dir ?? "left"}` : e.type === "dim" ? "to 35%" : e.type === "undim" ? "to full strength" : e.type === "travel" ? "keeps running" : "");
const ADD_TYPES = ["show", "hide"] as const;
const propLabel = (p: Prop) => `${propKindWord(p)}: ${propName(p)}`;

interface Props {
  meta: Meta;
  /** The group or effect subgroup whose effects are edited. */
  node: Container;
  index: DiagramIndex | null;
  /** Plays this group's effects on the canvas. */
  onPlay(): void;
  /** Shows the step of a prop's group and plays how it appears. */
  onPreviewProp(id: string): void;
}

/**
 * The effects of the selected group, in the order they apply: what each one does (type out, pop up, fade in, fade out), to which
 * prop or diagram element, when it starts (with the group or after its own fade), after what delay, and for how long.
 */
export function EffectsEditor({ meta, node: group, index, onPlay, onPreviewProp }: Props) {
  const s = useSetup();
  if (!carriesEffects(group)) {
    return <div className="effects" data-testid="effects-editor"><p className="hint">Effects belong to a group or a prop group. Select the group, or a prop group, in the list.</p></div>;
  }
  const effects = group.effects ?? [];
  const props = meta.props ?? [];
  const selectedEl = s.selection.size === 1 ? [...s.selection][0] : null;
  const problems = index ? effectProblems(meta, new Set(index.elements.keys())) : [];
  const targetLabel = (t: string) => (isElementTarget(t) ? `Diagram: ${index ? describeKey(t, index) : t}` : propLabel(props.find((p) => p.id === t) ?? { id: t, kind: "text", text: `missing ${t}`, x: 0, y: 0, fontSize: 1, color: "#000000" }));

  // The target a new effect gets: the selected prop when it suits the type, else the first prop that does, else the selected element.
  const defaultTarget = (type: EffectType): string | null => {
    const fits = (p: Prop) => (type !== "type" || p.kind === "text") && (type !== "draw" || p.kind === "drawing");
    const chosen = props.find((p) => p.id === s.selectedProp && fits(p)) ?? props.find(fits);
    if (chosen && (type !== "hide" || s.selectedProp === chosen.id || !selectedEl)) return chosen.id;
    return type === "hide" || type === "show" ? selectedEl : null;
  };
  const add = (type: EffectType) => {
    const target = defaultTarget(type);
    if (!target) return;
    const drawn = props.find((p) => p.id === target);
    // a pen takes about as long as the line is long: a short line a second, a long scribble several
    const penLength = drawn?.kind === "drawing" ? penSeconds(drawn) : 1.5;
    s.addEffect(group.id, { id: newEffectId(), type, target, timing: "with", delay: 0, duration: type === "type" ? 1.2 : type === "draw" ? penLength : 0.8 });
  };
  const canAdd = (type: EffectType) => effects.length < MAX_EFFECTS_PER_GROUP && !!defaultTarget(type);
  const setNum = (e: Effect, field: "delay" | "duration", raw: string) => {
    if (raw === "") return;
    const v = Math.min(MAX_SECONDS, Math.max(field === "duration" ? 0.05 : 0, Number(raw)));
    s.patchEffect(group.id, e.id, { [field]: v });
  };

  return (
    <div className="effects" data-testid="effects-editor">
      <div className="fx-head">
        <h3>Effects</h3>
        <span className="hint">Run in this order when the group appears.</span>
        <button className="small" onClick={onPlay} disabled={effects.length === 0} data-testid="play-effects" title="Show this group's step and play its effects">▶ Play effects</button>
      </div>

      {effects.length === 0 && <p className="hint">None. Add a text or an image in the Props tab, then add an effect here.</p>}
      <ol className="fx-list">
        {effects.map((e, i) => {
          const bad = problems.filter((p) => p.nodeId === group.id && p.effectId === e.id);
          return (
            <li key={e.id} data-testid={`effect-${i}`}>
              <select aria-label={`Effect ${i + 1} type`} value={e.type} onChange={(ev) => s.patchEffect(group.id, e.id, { type: ev.target.value as EffectType })}>
                {EFFECT_TYPES.filter((t) => (BASIC_EFFECT_TYPES as readonly string[]).includes(t) || t === e.type).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <select aria-label={`Effect ${i + 1} target`} value={e.target} onChange={(ev) => s.patchEffect(group.id, e.id, { target: ev.target.value })}>
                {!props.some((p) => p.id === e.target) && <option value={e.target}>{targetLabel(e.target)}</option>}
                {props.map((p) => <option key={p.id} value={p.id}>{propLabel(p)}</option>)}
              </select>
              <button className="small" disabled={!selectedEl} title="Use the diagram element that is selected on the canvas" aria-label={`Effect ${i + 1} use selected element`} onClick={() => selectedEl && s.patchEffect(group.id, e.id, { target: selectedEl })}>Use selected element</button>
              {motionNote(e) && <span className="hint" data-testid={`effect-${i}-motion`}>{motionNote(e)}</span>}
              <select aria-label={`Effect ${i + 1} timing`} value={e.timing} onChange={(ev) => s.patchEffect(group.id, e.id, { timing: ev.target.value as Effect["timing"] })}>
                <option value="with">with the group</option>
                <option value="after">after the group</option>
              </select>
              <label className="fx-num">delay <input type="number" min={0} max={MAX_SECONDS} step={0.1} value={e.delay} aria-label={`Effect ${i + 1} delay in seconds`} onChange={(ev) => setNum(e, "delay", ev.target.value)} /> s</label>
              <label className="fx-num">takes <input type="number" min={0.05} max={MAX_SECONDS} step={0.1} value={e.duration} aria-label={`Effect ${i + 1} duration in seconds`} onChange={(ev) => setNum(e, "duration", ev.target.value)} /> s</label>
              <label className="check plain fx-click" title="Off: runs by itself when the group appears. On: waits until you click it on the control screen.">
                <input type="checkbox" checked={e.trigger === "click"} aria-label={`Effect ${i + 1} waits for a click`} onChange={(ev) => s.patchEffect(group.id, e.id, { trigger: ev.target.checked ? "click" : undefined })} />
                wait for a click
              </label>
              {e.type === "draw" && (
                <label className="check plain fx-click" title="Show a small pen following the line as it is drawn">
                  <input type="checkbox" checked={e.showPen !== false} aria-label={`Effect ${i + 1} shows a pen`} onChange={(ev) => s.patchEffect(group.id, e.id, { showPen: ev.target.checked ? undefined : false })} />
                  show pen
                </label>
              )}
              <span className="fx-buttons">
                <button className="small" disabled={i === 0} aria-label={`Move effect ${i + 1} up`} onClick={() => s.moveEffect(group.id, i, i - 1)}>↑</button>
                <button className="small" disabled={i === effects.length - 1} aria-label={`Move effect ${i + 1} down`} onClick={() => s.moveEffect(group.id, i, i + 1)}>↓</button>
                <button className="small" aria-label={`Remove effect ${i + 1}`} onClick={() => s.deleteEffect(group.id, e.id)}>×</button>
              </span>
              {bad.map((p) => <div key={p.message} className="fx-problem" role="status">{p.message}</div>)}
            </li>
          );
        })}
      </ol>

      <div className="fx-add">
        <span>Add:</span>
        {ADD_TYPES.map((t) => (
          <button key={t} className="small" disabled={!canAdd(t)} data-testid={`add-effect-${t}`} onClick={() => add(t)} title={canAdd(t) ? undefined : "Select a prop or a diagram element first"}>
            {TYPE_LABEL[t]}
          </button>
        ))}
      </div>
      <RevealList meta={meta} node={group} onPreview={onPreviewProp} />
    </div>
  );
}
