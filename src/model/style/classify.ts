// Classification of a flowchart for diagram styles (Phase 50.3; spec "Mermaid Modern", section 7).
// Pure TypeScript. Input is the facts Mermaid's diagram database gives; output says what each node and edge is,
// so a theme can map roles and tones to components. Results are keyed by element key (`n:<id>`, `e:<id>`).

export type Shape = "rect" | "round" | "stadium" | "subroutine" | "cylinder" | "circle" | "doublecircle" | "rhombus" | "hexagon" | "parallelogram" | "trapezoid" | "asymmetric";
export type Role = "start" | "step" | "question" | "reject" | "end";
export type Tone = "go" | "reject" | "neutral" | "keep" | "eval";
export type EdgeStyle = "solid" | "dotted" | "thick";

export interface GraphIn {
  /** In source order. `shape` is Mermaid's own name (`square`, `diamond`, ...). */
  nodes: { id: string; text: string; shape: string; classes: string[] }[];
  /** In source order. An endpoint may be a subgraph id. */
  edges: { id: string; start: string; end: string; text?: string; stroke?: string }[];
  subgraphs: { id: string; nodes: string[] }[];
}

export interface ClassifyOptions {
  /** `:::name` to tag, from the theme's `mapping.classMap`. A tag is a role, or a tone. */
  classMap?: Record<string, string>;
  /** Labels shown as a chip instead of text, compared in lower case (`mapping.edgeLabels.asChip`). */
  chipLabels?: string[];
  chipCase?: "upper" | "lower" | "none";
  /** Hints from `%% @node` and `%% @edge` comments. They win over every rule. Keyed by raw node id and edge id. */
  nodeHints?: Record<string, { role?: Role; tone?: Tone }>;
  edgeHints?: Record<string, { tone?: Tone; chip?: string; label?: string }>;
}

export interface NodeClass {
  role: Role;
  tone: Tone;
  shape: Shape;
  /** The label split at `<br>` and `\n`. */
  lines: string[];
  /** Innermost subgraph (raw id), if any. */
  group?: string;
  onSpine: boolean;
}

export interface EdgeClass {
  /** The real nodes at each end: a subgraph endpoint is replaced by its entry or exit node. */
  from: string;
  to: string;
  tone: Tone;
  style: EdgeStyle;
  /** Closes a cycle: drawn dashed in the feedback lane. */
  back: boolean;
  onSpine: boolean;
  chip?: string;
  label?: string;
}

export interface Classification {
  nodes: Map<string, NodeClass>;
  edges: Map<string, EdgeClass>;
  /** Node keys from the start to the end of the spine, in order. Empty when there are no nodes. */
  spine: string[];
}

const SHAPES: Record<string, Shape> = {
  square: "rect",
  rect: "rect",
  round: "round",
  stadium: "stadium",
  subroutine: "subroutine",
  cylinder: "cylinder",
  circle: "circle",
  doublecircle: "doublecircle",
  diamond: "rhombus",
  hexagon: "hexagon",
  lean_right: "parallelogram",
  lean_left: "parallelogram",
  trapezoid: "trapezoid",
  inv_trapezoid: "trapezoid",
  odd: "asymmetric",
};

/** Unknown shapes fall back to `rect` (the spec's UNKNOWN_SHAPE case). */
export const shapeOf = (mermaidType: string): Shape => SHAPES[mermaidType] ?? "rect";

const TERMINAL_SHAPES: ReadonlySet<Shape> = new Set(["cylinder", "stadium", "circle", "doublecircle"]);
const ROLES: ReadonlySet<string> = new Set(["start", "step", "question", "reject", "end"]);
const TONES: ReadonlySet<string> = new Set(["go", "reject", "neutral", "keep", "eval"]);

export const nodeKey = (id: string): string => `n:${id}`;
export const edgeKey = (id: string): string => `e:${id}`;

export const splitLines = (text: string): string[] => text.split(/<br\s*\/?>|\\n|\n/i).map((l) => l.trim());

export function classify(g: GraphIn, opts: ClassifyOptions = {}): Classification {
  const nodeIds = g.nodes.map((n) => n.id);
  const order = new Map(nodeIds.map((id, i) => [id, i]));
  const nodeById = new Map(g.nodes.map((n) => [n.id, n]));
  const sgById = new Map(g.subgraphs.map((s) => [s.id, s]));

  // plain nodes inside a subgraph, nested ones included, in source order
  const leavesCache = new Map<string, string[]>();
  const leavesOf = (sg: string, seen = new Set<string>()): string[] => {
    const cached = leavesCache.get(sg);
    if (cached) return cached;
    if (seen.has(sg)) return [];
    seen.add(sg);
    const out = new Set<string>();
    for (const m of sgById.get(sg)?.nodes ?? []) {
      if (sgById.has(m)) leavesOf(m, seen).forEach((x) => out.add(x));
      else if (nodeById.has(m)) out.add(m);
    }
    const list = [...out].sort((a, b) => order.get(a)! - order.get(b)!);
    leavesCache.set(sg, list);
    return list;
  };

  // An edge to a subgraph goes to its entry node (nothing inside points at it); an edge from one, from its exit node.
  const endpoint = (id: string, side: "entry" | "exit"): string | undefined => {
    if (!sgById.has(id)) return nodeById.has(id) ? id : undefined;
    const inside = leavesOf(id);
    if (!inside.length) return undefined;
    const set = new Set(inside);
    const hit = new Set<string>();
    for (const e of g.edges) if (set.has(e.start) && set.has(e.end)) hit.add(side === "entry" ? e.end : e.start);
    return inside.find((n) => !hit.has(n)) ?? inside[0];
  };

  interface E { id: string; from: string; to: string; text: string; stroke: string }
  const edges: E[] = [];
  for (const e of g.edges) {
    const from = endpoint(e.start, "exit");
    const to = endpoint(e.end, "entry");
    if (from && to) edges.push({ id: e.id, from, to, text: e.text ?? "", stroke: e.stroke ?? "normal" });
  }

  const out = new Map<string, E[]>(nodeIds.map((id) => [id, []]));
  const incoming = new Map<string, E[]>(nodeIds.map((id) => [id, []]));
  for (const e of edges) {
    if (e.from === e.to) continue; // a self loop is a back edge and changes no degree
    out.get(e.from)!.push(e);
    incoming.get(e.to)!.push(e);
  }

  // 1. the start: the first node nothing points at (the first node when everything is in a cycle)
  const start = nodeIds.find((id) => incoming.get(id)!.length === 0) ?? nodeIds[0];

  // back edges and a post-order, by iterative depth-first search from the start, then from anything left over
  const back = new Set<string>(edges.filter((e) => e.from === e.to).map((e) => e.id));
  const state = new Map<string, 0 | 1 | 2>();
  const post: string[] = [];
  const dfs = (root: string) => {
    if (state.get(root)) return;
    const stack: { n: string; i: number }[] = [{ n: root, i: 0 }];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = out.get(top.n)![top.i++];
      if (!next) {
        state.set(top.n, 2);
        post.push(top.n);
        stack.pop();
        continue;
      }
      const s = state.get(next.to);
      if (s === 1) back.add(next.id);
      else if (!s) {
        state.set(next.to, 1);
        stack.push({ n: next.to, i: 0 });
      }
    }
  };
  if (start !== undefined) dfs(start);
  nodeIds.forEach(dfs);

  // 2 to 5. roles
  const classMap = opts.classMap ?? {};
  const roleOf = new Map<string, Role>();
  const toneTag = new Map<string, Tone>();
  const roleTag = new Map<string, Role>();
  for (const n of g.nodes) {
    for (const c of n.classes) {
      const tag = classMap[c];
      if (tag && ROLES.has(tag)) roleTag.set(n.id, tag as Role);
      else if (tag && TONES.has(tag)) toneTag.set(n.id, tag as Tone);
    }
  }
  const shape = (id: string) => shapeOf(nodeById.get(id)!.shape);
  const isLeaf = (id: string) => out.get(id)!.length === 0;
  const questions = new Set(nodeIds.filter((id) => shape(id) === "rhombus"));
  for (const id of nodeIds) {
    let role: Role;
    if (id === start) role = "start";
    else if (questions.has(id)) role = "question";
    else if (isLeaf(id) && TERMINAL_SHAPES.has(shape(id))) role = "end";
    else if (isLeaf(id) && incoming.get(id)!.some((e) => questions.has(e.from))) role = "reject";
    else role = "step";
    roleOf.set(id, opts.nodeHints?.[id]?.role ?? roleTag.get(id) ?? role);
  }

  // 6. the spine: the longest path from the start to an end node, over edges that are not back edges
  const forward = (id: string) => out.get(id)!.filter((e) => !back.has(e.id));
  let targets = nodeIds.filter((id) => roleOf.get(id) === "end");
  if (!targets.length) targets = nodeIds.filter((id) => forward(id).length === 0 && roleOf.get(id) !== "reject");
  const target = new Set(targets);
  const dist = new Map<string, number>();
  const via = new Map<string, E>();
  for (const id of post) { // children come before parents
    if (target.has(id)) { dist.set(id, 0); continue; }
    let best = -1;
    for (const e of forward(id)) {
      const d = dist.get(e.to);
      if (d !== undefined && d + 1 > best) { best = d + 1; via.set(id, e); } // strictly longer: ties keep source order
    }
    if (best >= 0) dist.set(id, best);
  }
  const spine: string[] = [];
  const spineEdges = new Set<string>();
  if (start !== undefined) {
    spine.push(start);
    for (let cur = start, hop = via.get(cur); dist.has(start) && hop; cur = hop.to, hop = via.get(cur)) {
      spineEdges.add(hop.id);
      spine.push(hop.to);
    }
  }
  const onSpineNode = new Set(spine);

  // subgraph membership: the smallest subgraph that holds the node
  const groupOf = new Map<string, string>();
  [...g.subgraphs].sort((a, b) => leavesOf(b.id).length - leavesOf(a.id).length).forEach((s) => leavesOf(s.id).forEach((n) => groupOf.set(n, s.id)));

  const nodes = new Map<string, NodeClass>();
  for (const n of g.nodes) {
    const role = roleOf.get(n.id)!;
    const defaultTone: Tone = role === "reject" ? "reject" : role === "end" ? "keep" : "neutral";
    nodes.set(nodeKey(n.id), {
      role,
      tone: opts.nodeHints?.[n.id]?.tone ?? toneTag.get(n.id) ?? defaultTone,
      shape: shape(n.id),
      lines: splitLines(n.text),
      group: groupOf.get(n.id),
      onSpine: onSpineNode.has(n.id),
    });
  }

  const chips = new Set((opts.chipLabels ?? []).map((l) => l.toLowerCase()));
  const edgesOut = new Map<string, EdgeClass>();
  for (const e of edges) {
    const isBack = back.has(e.id);
    const onSpine = !isBack && spineEdges.has(e.id);
    let tone: Tone = isBack ? "neutral" : onSpine ? "go" : roleOf.get(e.to) === "reject" ? "reject" : "neutral";
    const hint = opts.edgeHints?.[e.id];
    if (hint?.tone) tone = hint.tone;
    const text = splitLines(e.text).join(" ").trim();
    let chip = hint?.chip;
    let label = hint?.label;
    if (chip === undefined && label === undefined && text) {
      if (chips.has(text.toLowerCase())) chip = opts.chipCase === "lower" ? text.toLowerCase() : opts.chipCase === "none" ? text : text.toUpperCase();
      else label = text;
    }
    edgesOut.set(edgeKey(e.id), {
      from: e.from,
      to: e.to,
      tone,
      style: e.stroke === "dotted" ? "dotted" : e.stroke === "thick" ? "thick" : "solid",
      back: isBack,
      onSpine,
      ...(chip !== undefined ? { chip } : {}),
      ...(label !== undefined ? { label } : {}),
    });
  }

  return { nodes, edges: edgesOut, spine: spine.map(nodeKey) };
}

/** Convenience: the options a theme asks for (`mapping.classMap`, `mapping.edgeLabels`). */
export function optionsFromMapping(mapping: Record<string, unknown>): ClassifyOptions {
  const labels = (mapping.edgeLabels ?? {}) as { asChip?: string[]; chipCase?: "upper" | "lower" | "none" };
  return { classMap: (mapping.classMap ?? {}) as Record<string, string>, chipLabels: labels.asChip, chipCase: labels.chipCase };
}
