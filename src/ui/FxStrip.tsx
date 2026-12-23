import type { DiagramIndex } from "../diagram/elements";
import { isElementTarget, type Effect, type Prop } from "../model/effects";
import type { Meta } from "../model/presentation";
import type { Container } from "../model/tree";
import { describeKey } from "./describe";
import { propName } from "./propText";

const WORDS = { type: "type out", pop: "pop up", show: "fade in", hide: "fade out", draw: "pen draw", move: "move", dim: "dim", undim: "undim", settext: "change words", recolor: "change colour", scale: "resize", count: "count up", camera: "camera to", pulse: "pulse", travel: "travel", rotate: "rotate", fill: "fill", strike: "strike through", blur: "blur", spotlight: "spotlight", slide: "slide in", encircle: "circle", stamp: "stamp", mark: "mark" } as const;

interface Props {
  meta: Meta;
  /** The group of the current step. */
  group: Container;
  stepNumber?: number;
  fired: readonly string[];
  onFire(id: string): void;
  onReplay?(kind: "play" | "skip"): void;
  index: DiagramIndex | null;
  /** Image prop asset name to a thumbnail URL. */
  thumbs?: Readonly<Record<string, string>>;
}

/** A readable name for what an effect acts on: a prop's text or file, or the diagram element's label. */
function targetName(target: string, props: readonly Prop[], index: DiagramIndex | null): string {
  if (isElementTarget(target)) return index ? describeKey(target, index) : target;
  const p = props.find((x) => x.id === target);
  return p ? (p.kind === "text" ? `"${p.text.split("\n")[0].slice(0, 24)}"` : propName(p)) : target;
}

/**
 * The effects of this step that wait for the presenter's click, as buttons (Phase 30, slimmed in Phase 62: the list of everything a step
 * does was dropped from the presenter screen because it told the presenter nothing they needed). Nothing is shown for a step with no
 * click effect.
 */
export function FxStrip({ meta, group, fired, onFire, index }: Props) {
  const props = meta.props ?? [];
  const clicks: Effect[] = [];
  const walk = (n: Container) => { (n.effects ?? []).forEach((e) => { if (e.trigger === "click") clicks.push(e); }); n.children?.forEach(walk); };
  walk(group);
  if (clicks.length === 0) return null;
  return (
    <div className="fx-strip fx-clicks" data-testid="fx-strip">
      <span className="fx-clicks-label">Waits for your click</span>
      {clicks.map((e) => {
        const done = fired.includes(e.id);
        return (
          <button key={e.id} className="small primary fx-chip" disabled={done} onClick={() => onFire(e.id)} data-testid="fx-fire" title="Plays this effect now">
            {done ? "✓" : "▶"} {WORDS[e.type]} {targetName(e.target, props, index)}
          </button>
        );
      })}
    </div>
  );
}
