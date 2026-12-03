import { z } from "zod";
import { EffectSchema, MAX_EFFECTS_PER_GROUP, flattenEffects, flattenProps, makesPropAppear, type Effect } from "./effects";

/**
 * The group tree (Phase 28). A group may hold subgroups, which may hold subgroups, four numbers deep (`1`, `1.x`, `1.x.y`, `1.x.y.a`).
 * A subgroup is either a plain one (diagram elements and subgroups) or an *effect* subgroup (props, effects and subgroups). Pure
 * TypeScript, no DOM. Numbers are derived from position and never stored. An element belongs to one place, a prop to at most one.
 * Subgroups are structure and timing inside one presenter step; they add no steps of their own.
 */

/** The deepest a number goes: the group, then three levels of subgroups. */
export const MAX_DEPTH = 4;
export const MAX_NODES = 200;
const MAX_SECONDS = 60;

export type NodeKind = "elements" | "effects";

export interface SubNode {
  id: string;
  name: string;
  kind: NodeKind;
  /** `with`: starts together with the group (plus `delay`). `after`: starts when the siblings before it have finished. Absent means `with`. */
  timing?: "with" | "after";
  /** Seconds added to the start of everything under this node. Absent means 0. */
  delay?: number;
  elements?: string[];
  /** Ids of the props this node owns (effect subgroups). */
  props?: string[];
  effects?: Effect[];
  children?: SubNode[];
}

export const SubNodeSchema: z.ZodType<SubNode> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(64),
    name: z.string().max(80),
    kind: z.enum(["elements", "effects"]),
    timing: z.enum(["with", "after"]).optional(),
    delay: z.number().finite().min(0).max(MAX_SECONDS).optional(),
    elements: z.array(z.string()).optional(),
    props: z.array(z.string()).optional(),
    effects: z.array(EffectSchema).max(MAX_EFFECTS_PER_GROUP).optional(),
    children: z.array(SubNodeSchema).optional(),
  }),
);

/** What a group and a subgroup have in common. A top-level group has no `kind` and accepts everything. */
export interface Container {
  id: string;
  name?: string;
  kind?: NodeKind;
  timing?: "with" | "after";
  delay?: number;
  elements?: string[];
  props?: string[];
  effects?: Effect[];
  children?: SubNode[];
}

export interface TreeMeta {
  groups: Container[];
}

export type Ref = { t: "element"; key: string } | { t: "prop"; id: string };

// ---- reading ----

/** The elements of a node and of its subgroups, depth first. */
export function allElements(n: Container): string[] {
  return [...(n.elements ?? []), ...(n.children ?? []).flatMap(allElements)];
}
/** The props a node owns and those of its subgroups, depth first. */
export const allProps = (n: Container): string[] => flattenProps(n);
/** The effects of a node and of its subgroups, depth first, in the order they apply. */
export const allEffects = (n: Container): Effect[] => flattenEffects(n);

/** How many levels a node has, itself included (a group with no subgroups has 1). */
export function height(n: Container): number {
  return 1 + Math.max(0, ...(n.children ?? []).map(height));
}

export interface Found {
  node: Container;
  /** Ids from the top-level group down to the node itself. */
  path: string[];
  parent: Container | null;
}

export function findNode(meta: TreeMeta, id: string): Found | null {
  const walk = (n: Container, path: string[], parent: Container | null): Found | null => {
    const here = [...path, n.id];
    if (n.id === id) return { node: n, path: here, parent };
    for (const c of n.children ?? []) {
      const f = walk(c, here, n);
      if (f) return f;
    }
    return null;
  };
  for (const g of meta.groups) {
    const f = walk(g, [], null);
    if (f) return f;
  }
  return null;
}

/** The number of nodes (groups and subgroups) in the tree. */
export const countNodes = (meta: TreeMeta): number => meta.groups.reduce((n, g) => n + 1 + countBelow(g), 0);
const countBelow = (n: Container): number => (n.children ?? []).reduce((c, k) => c + 1 + countBelow(k), 0);

/** A message when the tree breaks a rule of the format (too deep, too many nodes, a repeated id), else null. */
export function treeProblem(groups: readonly Container[]): string | null {
  const seen = new Set<string>();
  let nodes = 0;
  let problem: string | null = null;
  const walk = (n: Container, level: number) => {
    nodes++;
    if (seen.has(n.id)) problem ??= `The id "${n.id}" is used twice.`;
    seen.add(n.id);
    if (level > MAX_DEPTH) problem ??= `Subgroups go ${MAX_DEPTH} levels deep at most, counting the group.`;
    n.children?.forEach((c) => walk(c, level + 1));
  };
  groups.forEach((g) => walk(g, 1));
  return problem ?? (nodes > MAX_NODES ? `A presentation has at most ${MAX_NODES} groups and subgroups.` : null);
}

// ---- numbering ----

export interface Numbers {
  nodes: Map<string, string>;
  elements: Map<string, string>;
  props: Map<string, string>;
}

/**
 * The number of every group, subgroup, element and prop: the group's position (`2`), and inside a node its elements, then its props,
 * then its subgroups, each the node's number plus its place (`2.1`, `2.3`, `2.4`, and inside that subgroup `2.4.1`). An item that
 * appears twice keeps its first number.
 */
export function numbering(meta: TreeMeta): Numbers {
  const out: Numbers = { nodes: new Map(), elements: new Map(), props: new Map() };
  const walk = (n: Container, num: string) => {
    let k = 0;
    for (const e of n.elements ?? []) if (!out.elements.has(e)) out.elements.set(e, `${num}.${++k}`); else k++;
    for (const p of n.props ?? []) if (!out.props.has(p)) out.props.set(p, `${num}.${++k}`); else k++;
    for (const c of n.children ?? []) {
      const cn = `${num}.${++k}`;
      out.nodes.set(c.id, cn);
      walk(c, cn);
    }
  };
  meta.groups.forEach((g, i) => {
    out.nodes.set(g.id, String(i + 1));
    walk(g, String(i + 1));
  });
  return out;
}

// ---- locating ----

export interface Located {
  /** Ids from the group down to the node that owns the item, or null when nothing owns it. */
  owner: string[] | null;
  /** Every effect that names the item as its target, with the path to the node that holds it. */
  refs: { nodeId: string; effectId: string; path: string[] }[];
  /** Every node on a path to the owner or to a reference, except the owner and the referring nodes themselves. */
  ancestors: Set<string>;
}

/** Where an element or a prop is owned and where effects refer to it, so a screen can highlight those nodes. */
export function locate(meta: TreeMeta, ref: Ref): Located {
  const key = ref.t === "element" ? ref.key : ref.id;
  const out: Located = { owner: null, refs: [], ancestors: new Set() };
  const walk = (n: Container, path: string[]) => {
    const here = [...path, n.id];
    const owns = ref.t === "element" ? (n.elements ?? []).includes(key) : (n.props ?? []).includes(key);
    if (owns && !out.owner) out.owner = here;
    for (const e of n.effects ?? []) if (e.target === key) out.refs.push({ nodeId: n.id, effectId: e.id, path: here });
    n.children?.forEach((c) => walk(c, here));
  };
  meta.groups.forEach((g) => walk(g, []));
  for (const p of [out.owner, ...out.refs.map((r) => r.path)]) p?.slice(0, -1).forEach((id) => out.ancestors.add(id));
  return out;
}

// ---- timing ----

export interface Scheduled {
  effect: Effect;
  nodeId: string;
  /** Seconds from the moment the group appears. */
  start: number;
  end: number;
}

/**
 * When each effect of a group starts, in tree order. A node's effects start at the node's own start; a subgroup starts `delay`
 * seconds after its parent (`with`), or `delay` seconds after the effects of the node and the siblings before it have ended
 * (`after`). An effect's own `after the group` adds `revealSec` (the group's fade), and its `delay` is added on top.
 */
export function scheduleEffects(group: Container, revealSec: number): Scheduled[] {
  const out: Scheduled[] = [];
  const run = (n: Container, base: number): number => {
    let end = base;
    for (const e of n.effects ?? []) {
      const start = base + (e.timing === "after" ? revealSec : 0) + e.delay;
      out.push({ effect: e, nodeId: n.id, start, end: start + e.duration });
      end = Math.max(end, start + e.duration);
    }
    for (const c of n.children ?? []) {
      const cBase = c.timing === "after" ? end + (c.delay ?? 0) : base + (c.delay ?? 0);
      end = Math.max(end, run(c, cBase));
    }
    return end;
  };
  run(group, 0);
  return out;
}

// ---- editing (pure, immutable; a refused change returns the same meta) ----

const mapNode = (n: Container, id: string, fn: (n: Container) => Container): Container => {
  if (n.id === id) return fn(n);
  if (!n.children?.length) return n;
  const children = n.children.map((c) => mapNode(c, id, fn) as SubNode);
  return children.some((c, i) => c !== n.children![i]) ? { ...n, children } : n;
};
export const updateNode = <M extends TreeMeta>(meta: M, id: string, fn: (n: Container) => Container): M => ({ ...meta, groups: meta.groups.map((g) => mapNode(g, id, fn) as M["groups"][number]) });

const strip = (n: Container, ref: Ref): Container => {
  const next: Container = { ...n };
  if (ref.t === "element") {
    if (n.elements) next.elements = n.elements.filter((k) => k !== ref.key);
  } else if (n.props) next.props = n.props.filter((id) => id !== ref.id);
  if (n.children) next.children = n.children.map((c) => strip(c, ref) as SubNode);
  return next;
};

/** Removes an element or a prop from wherever it is owned. */
export const removeItem = <M extends TreeMeta>(meta: M, ref: Ref): M => ({ ...meta, groups: meta.groups.map((g) => strip(g, ref) as M["groups"][number]) });

/** True when a node may hold the item: a group holds both, a plain subgroup elements, an effect subgroup props. */
export const accepts = (n: Container, ref: Ref): boolean => !n.kind || (n.kind === "elements" ? ref.t === "element" : ref.t === "prop");

/** Adds a subgroup under `parentId`, at the end. Refused when too deep, over the node cap, or the id is taken. */
export function addSubgroup<M extends TreeMeta>(meta: M, parentId: string, node: { id: string; name: string; kind: NodeKind }): M {
  const f = findNode(meta, parentId);
  if (!f || f.path.length >= MAX_DEPTH || countNodes(meta) >= MAX_NODES || findNode(meta, node.id)) return meta;
  return updateNode(meta, parentId, (n) => ({ ...n, children: [...(n.children ?? []), { id: node.id, name: node.name, kind: node.kind }] }));
}

export const renameNode = <M extends TreeMeta>(meta: M, id: string, name: string): M => (findNode(meta, id) ? updateNode(meta, id, (n) => ({ ...n, name })) : meta);

/** Changes how a subgroup starts (a group has no timing of its own). */
export function setNodeTiming<M extends TreeMeta>(meta: M, id: string, patch: { timing?: "with" | "after"; delay?: number }): M {
  const f = findNode(meta, id);
  if (!f || !f.parent) return meta;
  return updateNode(meta, id, (n) => {
    const next: Container = { ...n };
    if (patch.timing !== undefined) patch.timing === "with" ? delete next.timing : (next.timing = patch.timing);
    if (patch.delay !== undefined) patch.delay === 0 ? delete next.delay : (next.delay = Math.min(MAX_SECONDS, Math.max(0, patch.delay)));
    return next;
  });
}

/**
 * Removes a subgroup. What it held is not lost: elements, props, effects and subgroups move to the parent, or, where the parent cannot
 * hold them (an elements subgroup cannot hold props, an effects subgroup cannot hold elements), to the nearest ancestor that can.
 */
export function deleteNode<M extends TreeMeta>(meta: M, id: string): M {
  const f = findNode(meta, id);
  if (!f || !f.parent) return meta;
  const node = f.node;
  const ancestors = f.path.slice(0, -1).reverse().map((a) => findNode(meta, a)!.node); // parent first, the group last
  const holder = (ref: Ref | "effects") => ancestors.find((a) => (ref === "effects" ? !a.kind || a.kind === "effects" : accepts(a, ref)))!.id;
  const stripped = (parent: Container) => (parent.children ?? []).filter((c) => c.id !== id);
  let next = updateNode(meta, f.parent.id, (p) => ({ ...p, children: [...stripped(p), ...(node.children ?? [])] }));
  for (const key of node.elements ?? []) next = updateNode(next, holder({ t: "element", key }), (n) => ({ ...n, elements: [...(n.elements ?? []), key] }));
  for (const pid of node.props ?? []) next = updateNode(next, holder({ t: "prop", id: pid }), (n) => ({ ...n, props: [...(n.props ?? []), pid] }));
  if (node.effects?.length) next = updateNode(next, holder("effects"), (n) => ({ ...n, effects: [...(n.effects ?? []), ...node.effects!] }));
  return next;
}

/** Moves a subgroup one place earlier (`-1`) or later (`1`) among its siblings. */
export function moveNode<M extends TreeMeta>(meta: M, id: string, dir: -1 | 1): M {
  const f = findNode(meta, id);
  if (!f || !f.parent) return meta;
  const sibs = f.parent.children ?? [];
  const at = sibs.findIndex((c) => c.id === id), to = at + dir;
  if (to < 0 || to >= sibs.length) return meta;
  const children = [...sibs];
  [children[at], children[to]] = [children[to], children[at]];
  return updateNode(meta, f.parent.id, (p) => ({ ...p, children }));
}

/**
 * The effects that make a prop appear (a pen drawing, a pop up, ...) belong to the prop's place in the tree, not to the prop, so
 * they have to travel with it: the ones on the node it leaves, or, for a prop that belonged to nothing, the first node that has
 * some. Effects elsewhere that act on the prop (a later fade out) stay where they are.
 */
function appearingEffectsOf(meta: TreeMeta, id: string): { from: string; effects: Effect[] } | null {
  const owner = locate(meta, { t: "prop", id }).owner;
  const pick = (n: Container) => (n.effects ?? []).filter((e) => e.target === id && makesPropAppear(e));
  if (owner) {
    const node = findNode(meta, owner[owner.length - 1])!.node;
    const own = pick(node);
    return own.length ? { from: node.id, effects: own } : null;
  }
  let found: { from: string; effects: Effect[] } | null = null;
  const walk = (n: Container) => {
    if (found) return;
    const e = pick(n);
    if (e.length) found = { from: n.id, effects: e };
    else n.children?.forEach(walk);
  };
  meta.groups.forEach(walk);
  return found;
}

/** Moves an element or a prop to another node (at `index` among that node's items of its kind, else the end). It leaves wherever it was. A prop takes its appearing effects with it (see `appearingEffectsOf`). */
export function moveItem<M extends TreeMeta>(meta: M, ref: Ref, toId: string, index?: number): M {
  const target = findNode(meta, toId);
  if (!target || !accepts(target.node, ref)) return meta;
  const list = (ref.t === "element" ? target.node.elements : target.node.props) ?? [];
  const id = ref.t === "element" ? ref.key : ref.id;
  let base: M = meta;
  if (ref.t === "prop") {
    const carried = appearingEffectsOf(meta, id);
    if (carried && carried.from !== toId) {
      const gone = new Set(carried.effects.map((e) => e.id));
      base = updateNode(meta, carried.from, (n) => {
        const rest = (n.effects ?? []).filter((e) => !gone.has(e.id));
        const next: Container = { ...n, effects: rest };
        if (rest.length === 0) delete next.effects;
        return next;
      });
      base = updateNode(base, toId, (n) => ({ ...n, effects: [...(n.effects ?? []), ...carried.effects] }));
    }
  }
  const without = removeItem(base, ref);
  return updateNode(without, toId, (n) => {
    const cur = [...((ref.t === "element" ? n.elements : n.props) ?? [])];
    cur.splice(Math.min(Math.max(0, index ?? list.length), cur.length), 0, id);
    return ref.t === "element" ? { ...n, elements: cur } : { ...n, props: cur };
  });
}

/** Moves a subgroup, with everything under it, to be the last subgroup of another node. Refused into itself, and when it would go too deep. */
export function moveSubtree<M extends TreeMeta>(meta: M, id: string, toId: string): M {
  const f = findNode(meta, id), t = findNode(meta, toId);
  if (!f || !t || !f.parent || t.path.includes(id) || f.parent.id === toId) return meta;
  if (t.path.length + height(f.node) > MAX_DEPTH) return meta;
  const detached = updateNode(meta, f.parent.id, (p) => ({ ...p, children: (p.children ?? []).filter((c) => c.id !== id) }));
  return updateNode(detached, toId, (n) => ({ ...n, children: [...(n.children ?? []), f.node as SubNode] }));
}

/** Renames elements everywhere in the tree (Replace diagram). Keys with no entry stay. */
export function renameElements<M extends TreeMeta>(meta: M, map: ReadonlyMap<string, string>): M {
  const seen = new Set<string>();
  const rename = (keys: readonly string[]) => keys.map((k) => map.get(k) ?? k).filter((k) => !seen.has(k) && !!seen.add(k));
  const walk = (n: Container): Container => {
    const next: Container = { ...n };
    if (n.elements) next.elements = rename(n.elements);
    if (n.children) next.children = n.children.map((c) => walk(c) as SubNode);
    return next;
  };
  return { ...meta, groups: meta.groups.map((g) => walk(g) as M["groups"][number]) };
}

// ---- effects and props on any node (Phase 29) ----

const withEffects = (n: Container, effects: Effect[]): Container => {
  const next: Container = { ...n };
  if (effects.length) next.effects = effects;
  else delete next.effects;
  return next;
};

/** True when a node may carry effects: a group, or an effect subgroup. */
export const carriesEffects = (n: Container): boolean => !n.kind || n.kind === "effects";

export function addNodeEffect<M extends TreeMeta>(meta: M, nodeId: string, effect: Effect): M {
  const f = findNode(meta, nodeId);
  if (!f || !carriesEffects(f.node) || (f.node.effects?.length ?? 0) >= MAX_EFFECTS_PER_GROUP) return meta;
  return updateNode(meta, nodeId, (n) => withEffects(n, [...(n.effects ?? []), effect]));
}
export const updateNodeEffect = <M extends TreeMeta>(meta: M, nodeId: string, effectId: string, patch: Partial<Omit<Effect, "id">>): M =>
  updateNode(meta, nodeId, (n) => (n.effects ? withEffects(n, n.effects.map((e) => (e.id === effectId ? { ...e, ...patch } : e))) : n));
export const removeNodeEffect = <M extends TreeMeta>(meta: M, nodeId: string, effectId: string): M =>
  updateNode(meta, nodeId, (n) => (n.effects ? withEffects(n, n.effects.filter((e) => e.id !== effectId)) : n));
export function moveNodeEffect<M extends TreeMeta>(meta: M, nodeId: string, from: number, to: number): M {
  const n = findNode(meta, nodeId)?.node.effects?.length ?? 0;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return meta;
  return updateNode(meta, nodeId, (c) => {
    const effects = [...c.effects!];
    effects.splice(to, 0, effects.splice(from, 1)[0]);
    return withEffects(c, effects);
  });
}

/** Removes every effect, in any node, that targets `target` (a prop that was deleted). */
export function removeEffectsTargeting<M extends TreeMeta>(meta: M, target: string): M {
  const walk = (n: Container): Container => {
    let next = n.effects?.some((e) => e.target === target) ? withEffects(n, n.effects.filter((e) => e.target !== target)) : n;
    if (n.children?.length) next = { ...next, children: n.children.map((c) => walk(c) as SubNode) };
    return next;
  };
  return { ...meta, groups: meta.groups.map((g) => walk(g) as M["groups"][number]) };
}
