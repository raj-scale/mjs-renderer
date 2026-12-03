import type { DiagramIndex } from "../diagram/elements";
import { isElementTarget, type Effect, type Prop } from "../model/effects";
import type { Meta } from "../model/presentation";
import { numbering, type Container } from "../model/tree";
import { describeKey } from "./describe";
import { DrawingThumb } from "./DrawingThumb";
import { propName } from "./propText";

const WORDS = { type: "type out", pop: "pop up", show: "fade in", hide: "fade out", draw: "pen draw" } as const;

interface Props {
  meta: Meta;
  /** The group of the current step. */
  group: Container;
  stepNumber: number;
  fired: readonly string[];
  onFire(id: string): void;
  onReplay(kind: "play" | "skip"): void;
  index: DiagramIndex | null;
  /** Image prop asset name to a thumbnail URL. */
  thumbs: Readonly<Record<string, string>>;
}

/** A readable name for what an effect acts on: a prop's text or file, or the diagram element's label. */
function targetName(target: string, props: readonly Prop[], index: DiagramIndex | null): string {
  if (isElementTarget(target)) return index ? describeKey(target, index) : target;
  const p = props.find((x) => x.id === target);
  return p ? (p.kind === "text" ? `"${p.text.split("\n")[0].slice(0, 24)}"` : propName(p)) : target;
}

/**
 * What the current step does, as the group tree (Phase 30): the group, then its subgroups indented, each with its numbered path, when
 * it starts, the props it owns as small previews and its effects as chips. A click effect is a button that plays it.
 */
export function FxStrip({ meta, group, stepNumber, fired, onFire, onReplay, index, thumbs }: Props) {
  const props = meta.props ?? [];
  const nums = numbering(meta);
  const nodes: { node: Container; num: string; depth: number }[] = [];
  const walk = (n: Container, num: string, depth: number) => {
    nodes.push({ node: n, num, depth });
    n.children?.forEach((c) => walk(c, nums.nodes.get(c.id) ?? num, depth + 1));
  };
  walk(group, String(stepNumber), 0);
  const shown = nodes.filter(({ node }) => (node.effects?.length ?? 0) > 0 || (node.props?.length ?? 0) > 0);

  const chip = (e: Effect) => {
    const label = `${WORDS[e.type]} ${targetName(e.target, props, index)}`;
    const when = e.trigger === "click" ? "on click" : [e.timing === "after" ? "after" : "", e.delay ? `+${e.delay}s` : ""].filter(Boolean).join(" ");
    if (e.trigger === "click") {
      const done = fired.includes(e.id);
      return (
        <button key={e.id} className="small primary fx-chip" disabled={done} onClick={() => onFire(e.id)} data-testid="fx-fire" title="Waits for your click">
          {done ? "✓" : "▶"} {label}
        </button>
      );
    }
    return <span key={e.id} className="fx-chip" title={when || "with the group"}>{label}{when && <small> · {when}</small>}</span>;
  };

  return (
    <div className="fx-strip" data-testid="fx-strip">
      <div className="fx-strip-head">
        <span>Effects at this step</span>
        <button className="small" onClick={() => onReplay("play")} data-testid="fx-replay">Replay effects</button>
        <button className="small" onClick={() => onReplay("skip")} data-testid="fx-skip" title="Finish any effect that is still running">Skip animation</button>
      </div>
      <ul className="fx-tree" role="tree" aria-label="Effects at this step">
        {shown.map(({ node, num, depth }) => (
          <li key={node.id} role="treeitem" aria-selected="false" aria-level={depth + 1} style={{ marginLeft: depth * 16 }}>
            <span className="fx-num-tag">{num}</span>
            {depth > 0 && <span className="fx-node-name">{node.name || "Subgroup"}{node.timing === "after" ? " · after" : ""}{node.delay ? ` · +${node.delay}s` : ""}</span>}
            {(node.props ?? []).map((id) => {
              const p = props.find((x) => x.id === id);
              if (!p) return null;
              if (p.kind === "drawing") return <DrawingThumb key={id} p={p} className="fx-thumb" />;
              return p.kind === "image" && thumbs[p.asset]
                ? <img key={id} className="fx-thumb" src={thumbs[p.asset]} alt={p.alt || p.asset} draggable={false} />
                : <span key={id} className="fx-thumb text" title={propName(p, 200)}>{p.kind === "text" ? p.text.split("\n")[0].slice(0, 14) : "▣"}</span>;
            })}
            {(node.effects ?? []).map(chip)}
          </li>
        ))}
      </ul>
    </div>
  );
}
