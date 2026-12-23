import { useState } from "react";
import { DrawingThumb } from "./DrawingThumb";
import { propKindWord, propName } from "./propText";
import type { DiagramIndex } from "../diagram/elements";
import { shapePoints, withReveals, type Effect, type Prop } from "../model/effects";
import type { Group, Meta } from "../model/presentation";
import { allEffects, numbering, type Container, type Numbers, type SubNode } from "../model/tree";
import { colorOf } from "./colors";
import { describeKey } from "./describe";
import { useSetup } from "./useSetup";

/** What the current selection owns or is referred by, as node and leaf ids, for highlighting rows. */
export interface Highlight {
  /** Nodes that own the selected item, and the leaves themselves (`el:<key>`, `prop:<id>`). */
  owner: ReadonlySet<string>;
  /** Nodes that hold an effect referring to the selected item. */
  refs: ReadonlySet<string>;
  /** Nodes on the way to either. */
  anc: ReadonlySet<string>;
}
/** The drop target id of the tray of props that belong to no group. */
export const UNASSIGNED = "__unassigned";
export const NO_HIGHLIGHT: Highlight = { owner: new Set(), refs: new Set(), anc: new Set() };

const TYPE_WORD: Record<Effect["type"], string> = { type: "Type out", pop: "Pop up", show: "Fade in", hide: "Fade out", draw: "Pen drawing", move: "Move", dim: "Dim", undim: "Undim", settext: "Change words", recolor: "Change colour", pulse: "Pulse ring", scale: "Resize", count: "Count up", camera: "Camera", travel: "Travelling packet", rotate: "Rotate", fill: "Fill", strike: "Strike through", blur: "Blur", spotlight: "Spotlight", slide: "Slide in", encircle: "Circle it", stamp: "Stamp", mark: "Mark text" };
const snippet = (p: Prop) => propName(p);

interface Ctx {
  meta: Meta;
  index: DiagramIndex | null;
  nums: Numbers;
  thumbs: Readonly<Record<string, string>>;
  hl: Highlight;
  color: string;
  isOpen(id: string): boolean;
  toggle(id: string): void;
  focusId: string;
  setFocus(id: string): void;
  drag(item: DragItem, ev: React.MouseEvent): void;
}
export type DragItem = { t: "el"; key: string } | { t: "prop"; id: string } | { t: "node"; id: string };

/** The label of what an effect acts on: a prop's text or file name, or a diagram element's label. */
function targetName(target: string, meta: Meta, index: DiagramIndex | null): string {
  const p = meta.props?.find((x) => x.id === target);
  if (p) return snippet(p);
  return index ? describeKey(target, index) : target;
}

/** One effect as a small tag: what it does, to what, and when. Plain text only. */
function Chip({ e, ctx }: { e: Effect; ctx: Ctx }) {
  const when = [e.timing === "after" ? "after" : "", e.delay > 0 ? `+${e.delay}s` : ""].filter(Boolean).join(" ");
  return (
    <span className="chip" data-effect-type={e.type} title={`${TYPE_WORD[e.type]} ${targetName(e.target, ctx.meta, ctx.index)}${when ? `, ${when}` : ""}, ${e.duration}s`}>
      <b>{TYPE_WORD[e.type]}</b> {targetName(e.target, ctx.meta, ctx.index)}{when && <i> {when}</i>}
    </span>
  );
}

/** A prop as a small preview: an image as its thumbnail, a text as a boxed T with its first words. */
/** A swatch of a polygon-like shape is cut to its outline (the border goes with the cut, which is fine at swatch size). */
function clipOf(p: Extract<Prop, { kind: "shape" }>): string | undefined {
  const pts = shapePoints(p.form, p.points);
  return pts ? `polygon(${pts.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(",")})` : undefined;
}

export function PropPreview({ p, thumbs, big = false }: { p: Prop; thumbs: Readonly<Record<string, string>>; big?: boolean }) {
  return <Preview p={p} ctx={{ thumbs } as Ctx} big={big} />;
}
function Preview({ p, ctx, big = false }: { p: Prop; ctx: Ctx; big?: boolean }) {
  if (p.kind === "drawing") return <DrawingThumb p={p} className={`thumb draw${big ? " big" : ""}`} size={big ? 34 : 28} />;
  if (p.kind === "shape") return <span className={`thumb shape${big ? " big" : ""}`} aria-hidden="true" style={{ background: p.fill, borderRadius: p.form === "ellipse" ? "50%" : 3, clipPath: clipOf(p), border: p.stroke ? `1px solid ${p.stroke}` : "1px solid rgba(0,0,0,.15)" }} />;
  return p.kind === "image" ? (
    ctx.thumbs[p.asset] ? <img className={`thumb${big ? " big" : ""}`} src={ctx.thumbs[p.asset]} alt="" draggable={false} onDragStart={(e) => e.preventDefault()} /> : <span className="thumb none" aria-hidden="true">▣</span>
  ) : (
    <span className={`tbox${big ? " big" : ""}`}><b aria-hidden="true">T</b><span>{snippet(p)}</span></span>
  );
}

function shapeIcon(key: string, index: DiagramIndex | null): string {
  const kind = index?.elements.get(key)?.kind;
  return kind === "edge" ? "→" : kind === "subgraph" ? "▢" : "▭";
}

/** Rows below one group: its elements, props and subgroups, nested. */
export function GroupTree({ meta, group, groupIndex, index, thumbs, hl, openState }: {
  meta: Meta;
  group: Group;
  groupIndex: number;
  index: DiagramIndex | null;
  thumbs: Readonly<Record<string, string>>;
  hl: Highlight;
  openState: { isOpen(id: string, def: boolean): boolean; toggle(id: string, def: boolean): void };
}) {
  const s = useSetup();
  const [focusId, setFocus] = useState(group.id);
  const nums = numbering(meta);
  const ctx: Ctx = {
    meta, index, nums, thumbs, hl, color: colorOf(group, groupIndex),
    isOpen: (id) => hl.anc.has(id) || hl.owner.has(id) || openState.isOpen(id, true),
    toggle: (id) => openState.toggle(id, true),
    focusId, setFocus,
    drag: (item, ev) => startDrag(item, ev, s),
  };

  /** Arrow keys move through the visible rows; right opens, left closes or goes to the parent; Enter chooses. */
  const onKeyDown = (ev: React.KeyboardEvent<HTMLUListElement>) => {
    const rows = [...ev.currentTarget.querySelectorAll<HTMLElement>("[data-tree-row]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const cur = rows[at];
    const go = (el?: HTMLElement) => { if (el) { ev.preventDefault(); el.focus(); setFocus(el.dataset.treeRow!); } };
    if (ev.key === "ArrowDown") go(rows[at + 1]);
    else if (ev.key === "ArrowUp") go(rows[at - 1]);
    else if (ev.key === "Home") go(rows[0]);
    else if (ev.key === "End") go(rows[rows.length - 1]);
    else if (ev.key === "ArrowRight" && cur.getAttribute("aria-expanded") === "false") { ev.preventDefault(); ctx.toggle(cur.dataset.treeRow!); }
    else if (ev.key === "ArrowRight" && cur.getAttribute("aria-expanded") === "true") go(rows[at + 1]);
    else if (ev.key === "ArrowLeft" && cur.getAttribute("aria-expanded") === "true") { ev.preventDefault(); ctx.toggle(cur.dataset.treeRow!); }
    else if (ev.key === "ArrowLeft") go(rows.slice(0, at).reverse().find((r) => Number(r.getAttribute("aria-level")) < Number(cur.getAttribute("aria-level"))));
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); cur.click(); }
  };

  return (
    <ul role="tree" className="gtree" aria-label={`Contents of group ${groupIndex + 1}`} data-testid={`tree-${groupIndex}`} onKeyDown={onKeyDown}>
      <Items node={group} level={2} ctx={ctx} />
    </ul>
  );
}

/** The leaves and subgroups of one node, at an aria level. */
function Items({ node, level, ctx }: { node: Container; level: number; ctx: Ctx }) {
  return (
    <>
      {(node.elements ?? []).map((key) => <ElementLeaf key={`el:${key}`} elKey={key} level={level} ctx={ctx} />)}
      {(node.props ?? []).map((id) => {
        const p = ctx.meta.props?.find((x) => x.id === id);
        return p ? <PropLeaf key={`prop:${id}`} prop={p} level={level} ctx={ctx} /> : null;
      })}
      {(node.children ?? []).map((c) => <NodeRow key={c.id} node={c} level={level} ctx={ctx} />)}
    </>
  );
}

function ElementLeaf({ elKey, level, ctx }: { elKey: string; level: number; ctx: Ctx }) {
  const s = useSetup();
  const id = `el:${elKey}`;
  const on = ctx.hl.owner.has(id);
  const loc = ctx.nums.elements.get(elKey);
  return (
    <li
      role="treeitem"
      aria-level={level}
      aria-selected={s.selection.has(elKey)}
      aria-label={`Element ${loc ?? ""} ${describeKey(elKey, ctx.index)}`}
      tabIndex={ctx.focusId === id ? 0 : -1}
      data-tree-row={id}
      data-testid={`leaf-${elKey}`}
      className={`leaf el${on ? " hl-owner" : ""}${s.selection.has(elKey) ? " sel" : ""}`}
      style={{ ["--gc" as string]: ctx.color }}
      onFocus={() => ctx.setFocus(id)}
      onMouseDown={(ev) => ctx.drag({ t: "el", key: elKey }, ev)}
      onClick={() => { s.selectProp(null); s.select([elKey]); }}
    >
      <span className="lnum">{loc}</span>
      <span className="icon" aria-hidden="true">{shapeIcon(elKey, ctx.index)}</span>
      <span className="lname">{describeKey(elKey, ctx.index)}</span>
    </li>
  );
}

function PropLeaf({ prop, level, ctx }: { prop: Prop; level: number; ctx: Ctx }) {
  const s = useSetup();
  const id = `prop:${prop.id}`;
  const on = ctx.hl.owner.has(id);
  const loc = ctx.nums.props.get(prop.id);
  return (
    <li
      role="treeitem"
      aria-level={level}
      aria-selected={s.selectedProp === prop.id}
      aria-label={`${propKindWord(prop)} prop ${loc ?? ""} ${snippet(prop)}`}
      tabIndex={ctx.focusId === id ? 0 : -1}
      data-tree-row={id}
      data-testid={`leaf-prop-${prop.id}`}
      className={`leaf prop${on ? " hl-owner" : ""}${s.selectedProp === prop.id ? " sel" : ""}`}
      onFocus={() => ctx.setFocus(id)}
      onMouseDown={(ev) => ctx.drag({ t: "prop", id: prop.id }, ev)}
      onClick={() => { s.select([]); s.selectProp(prop.id); }}
    >
      <span className="lnum">{loc}</span>
      <Preview p={prop} ctx={ctx} big />
      <span className="effs">
        {withReveals(ctx.meta).groups.flatMap(allEffects).filter((e) => e.target === prop.id).map((e) => <Chip key={e.id} e={e} ctx={ctx} />)}
      </span>
    </li>
  );
}

function NodeRow({ node, level, ctx }: { node: SubNode; level: number; ctx: Ctx }) {
  const s = useSetup();
  const open = ctx.isOpen(node.id);
  const fx = node.kind === "effects";
  const num = ctx.nums.nodes.get(node.id);
  const active = s.activeNodeId === node.id;
  const owned = (node.props ?? []).map((id) => ctx.meta.props?.find((p) => p.id === id)).filter((p): p is Prop => !!p);
  const hasKids = (node.elements?.length ?? 0) + (node.props?.length ?? 0) + (node.children?.length ?? 0) > 0;
  const cls = `node ${fx ? "fx" : "elements"}${active ? " active" : ""}${ctx.hl.owner.has(node.id) ? " hl-owner" : ""}${ctx.hl.refs.has(node.id) ? " hl-ref" : ""}${ctx.hl.anc.has(node.id) ? " hl-anc" : ""}`;
  return (
    <li
      role="treeitem"
      aria-level={level}
      aria-expanded={hasKids ? open : undefined}
      aria-selected={active}
      aria-label={`${fx ? "Effect group" : "Element group"} ${num ?? ""} ${node.name}`}
      tabIndex={ctx.focusId === node.id ? 0 : -1}
      data-tree-row={node.id}
      data-node-id={node.id}
      data-group-id={node.id}
      data-testid={`node-${node.id}`}
      data-kind={node.kind}
      className={cls}
      style={{ ["--gc" as string]: ctx.color }}
      onFocus={(e) => { if (e.target === e.currentTarget) ctx.setFocus(node.id); }}
      onClick={(e) => { e.stopPropagation(); s.setActiveNode(node.id, true); }}
    >
      <div className="nhead" onMouseDown={(ev) => ctx.drag({ t: "node", id: node.id }, ev)}>
        {hasKids ? (
          <button className="disc" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); ctx.toggle(node.id); }}>{open ? "▾" : "▸"}</button>
        ) : <span className="disc" aria-hidden="true" />}
        <span className={`marker ${fx ? "bolt" : "sq"}`} aria-hidden="true">{fx ? "⚡" : ""}</span>
        <span className="lnum">{num}</span>
        <span className="nname">{node.name || (fx ? "Props" : "Subgroup")}</span>
        {node.timing === "after" || node.delay ? <span className="chip when" title="When this starts">{node.timing === "after" ? "after" : "with"}{node.delay ? ` +${node.delay}s` : ""}</span> : null}
        {!fx && <span className="count" title="Elements in this subgroup">{(node.elements?.length ?? 0)}</span>}
      </div>
      {fx && (
        <div className="strip" aria-hidden={owned.length === 0}>
          {owned.map((p) => <Preview key={p.id} p={p} ctx={ctx} />)}
          {(node.effects ?? []).map((e) => <Chip key={e.id} e={e} ctx={ctx} />)}
        </div>
      )}
      {hasKids && open && (
        <ul role="group" className="kids">
          <Items node={node} level={level + 1} ctx={ctx} />
        </ul>
      )}
    </li>
  );
}

/** Press and drag a row onto another node to move it there (an element or prop into a node that takes it, a subgroup under a node). */
export function startDrag(item: DragItem, ev: React.MouseEvent, s: ReturnType<typeof useSetup.getState>, fromButton = false) {
  if (ev.button !== 0 || (!fromButton && (ev.target as HTMLElement).closest("button, input, select, textarea"))) return;
  const sx = ev.clientX, sy = ev.clientY;
  const label = (ev.currentTarget as HTMLElement).textContent?.trim().slice(0, 40) || "Item"; // read now: the event's currentTarget is gone later
  let ghost: HTMLDivElement | null = null;
  let target: Element | null = null;
  const setTarget = (t: Element | null) => {
    if (t === target) return;
    target?.removeAttribute("data-drop-target");
    target = t;
    target?.setAttribute("data-drop-target", "");
  };
  const move = (m: MouseEvent) => {
    if (!ghost) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      ghost = document.createElement("div");
      ghost.className = "drag-ghost";
      ghost.textContent = label;
      document.body.append(ghost);
      document.body.classList.add("dragging-elements");
    }
    ghost.style.left = `${m.clientX + 12}px`;
    ghost.style.top = `${m.clientY + 12}px`;
    setTarget(document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-node-id]") ?? null);
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    if (!ghost) return;
    const to = target?.getAttribute("data-node-id");
    ghost.remove();
    document.body.classList.remove("dragging-elements");
    setTarget(null);
    const swallow = (c: MouseEvent) => c.stopPropagation();
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    if (!to) return;
    if (to === UNASSIGNED) return void (item.t === "prop" && s.unassignProp(item.id)); // dropped on "Props with no group"
    if (item.t === "el") s.moveItem({ t: "element", key: item.key }, to);
    else if (item.t === "prop") s.moveItem({ t: "prop", id: item.id }, to);
    else s.moveSubtree(item.id, to);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}
