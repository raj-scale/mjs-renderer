// Draws a diagram slide from a spec and a kit (Phase 57). Pure: no DOM, so the `dp` command line and the tests run it the same way.
// The spec says what the diagram is (nodes on a grid, edges, steps); the kit says how it looks. Every node is a group `n-<id>` and
// every edge a group `e-<from>-<to>` (with its label in `l-<from>-<to>`), so the SVG importer makes each one a reveal unit.
import { z } from "zod";
import type { Kit } from "./kit";

const Id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/, "ids are letters, digits, - and _, starting with a letter");
const Text = (n: number) => z.string().min(1).max(n);

export const NodeSpec = z.object({
  id: Id,
  kind: z.enum(["card", "hub"]).default("card"),
  title: Text(40),
  eyebrow: Text(24).optional(),
  sub: Text(48).optional(),
  icon: z.string().optional(),
  tone: z.string().optional(),
  /** What the node means (`new`, `people`, `logic`, `service`, `record`, `context` in every palette): the palette picks the colour. A `tone` wins over a role. */
  role: z.string().optional(),
  /** The column, left to right from 0. */
  col: z.number().int().min(0).max(7),
  /** The row within the column, 0 on the main line, negative above, positive below (halves are fine). */
  row: z.number().min(-4).max(4).default(0),
  /** Small tags inside a hub. */
  chips: z.array(Text(14)).max(6).optional(),
  /** A bold amber outline for the node the slide is about. */
  accent: z.boolean().optional(),
});

const Side = z.enum(["left", "right", "top", "bottom"]);
export const EdgeSpec = z.object({
  from: Id,
  to: Id,
  /** A type from the kit's `edges` (flow, accent, feedback by default). */
  type: z.string().default("flow"),
  label: Text(20).optional(),
  exit: Side.optional(),
  enter: Side.optional(),
});

export const StepSpec = z.object({
  name: Text(60),
  notes: z.string().max(1200).default(""),
  /** One line shown at the bottom while the step is current. */
  footnote: z.string().max(200).optional(),
  nodes: z.array(Id).min(1),
});

export const DiagramSpecSchema = z.object({
  /** The slide headline. The diagram never draws it: `dp new-diagram-slide` makes it the slide's title prop (`--title` overrides). */
  title: Text(80).optional(),
  nodes: z.array(NodeSpec).min(1).max(24),
  edges: z.array(EdgeSpec).max(48).default([]),
  steps: z.array(StepSpec).min(1).max(20),
});
export type DiagramSpec = z.infer<typeof DiagramSpecSchema>;
type Node = z.infer<typeof NodeSpec>;
type Edge = z.infer<typeof EdgeSpec>;

export interface BuiltDiagram {
  /** Just the flow: a transparent SVG with no title, footer or background. */
  svg: string;
  /** The marker definitions the body uses, and the body itself (what the slide is made of). */
  defs: string;
  body: string;
  width: number;
  height: number;
  /** The headline the spec asked for, if any. */
  title?: string;
  groups: { id: string; name: string; notes: string; footnote?: string; elements: string[]; color: string }[];
  warnings: string[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Air around the cards so strokes at the edge are not clipped. */
const PAD = 8;
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Text is not measured: about this wide, which is enough to size a card. */
const estimate = (t: string, size: number, em = 0.54) => t.length * size * em;

interface Box { x: number; y: number; w: number; h: number }
const port = (b: Box, side: "left" | "right" | "top" | "bottom"): [number, number] =>
  side === "right" ? [b.x + b.w, b.y + b.h / 2] : side === "left" ? [b.x, b.y + b.h / 2] : side === "top" ? [b.x + b.w / 2, b.y] : [b.x + b.w / 2, b.y + b.h];

export function buildDiagram(input: unknown, kit: Kit, icons: Record<string, string>): BuiltDiagram {
  const spec = DiagramSpecSchema.parse(input);
  // a role that carries an accent outline (`new`) gives it to the node unless the node says otherwise
  spec.nodes = spec.nodes.map((n) => (n.role && kit.roles[n.role]?.accent && n.accent === undefined ? { ...n, accent: true } : n));
  const warnings: string[] = [];
  const byId = new Map<string, Node>();
  for (const n of spec.nodes) {
    if (byId.has(n.id)) throw new Error(`Two nodes have the id "${n.id}".`);
    byId.set(n.id, n);
    if (n.icon && !icons[n.icon]) throw new Error(`Node ${n.id}: no icon "${n.icon}" in the kit. Icons: ${Object.keys(icons).join(", ")}. (Not in the kit? File a suggestion with the dp suggest command and use the closest icon meanwhile.)`);
    if (n.role && !kit.roles[n.role]) throw new Error(`Node ${n.id}: no role "${n.role}". Roles: ${Object.keys(kit.roles).join(", ")}.`);
    if (n.tone && !kit.tones[n.tone]) throw new Error(`Node ${n.id}: no tone "${n.tone}". Tones: ${Object.keys(kit.tones).join(", ")}.`);
  }
  for (const e of spec.edges) {
    if (!byId.has(e.from) || !byId.has(e.to)) throw new Error(`Edge ${e.from} to ${e.to}: unknown node.`);
    if (!kit.edges[e.type]) throw new Error(`Edge ${e.from} to ${e.to}: no edge type "${e.type}". Types: ${Object.keys(kit.edges).join(", ")}.`);
  }
  // steps: every node in exactly one
  const stepOf = new Map<string, number>();
  spec.steps.forEach((s, i) => s.nodes.forEach((id) => {
    if (!byId.has(id)) throw new Error(`Step "${s.name}" lists unknown node "${id}".`);
    if (stepOf.has(id)) throw new Error(`Node "${id}" is in two steps.`);
    stepOf.set(id, i);
  }));
  for (const n of spec.nodes) if (!stepOf.has(n.id)) throw new Error(`Node "${n.id}" is in no step, so it would never appear.`);

  const L = kit.layout, S = kit.sizes, C = kit.colors;
  const tone = (n: Node) => kit.tones[n.tone ?? (n.role ? kit.roles[n.role]!.tone : n.kind === "hub" ? "amber" : "indigo")];

  // ---- sizes
  const sizeOf = (n: Node): { w: number; h: number } => {
    if (n.kind === "hub") {
      const rows = Math.ceil((n.chips?.length ?? 0) / 2);
      return { w: Math.max(S.hub.w, estimate(n.title, S.hub.title, 0.5) + 36), h: 126 + rows * 24 + 8 };
    }
    const c = S.card;
    const text = Math.max(estimate(n.title, c.title, 0.58), estimate(n.sub ?? "", c.sub), estimate(n.eyebrow ?? "", c.eyebrow, 0.66));
    return { w: Math.max(n.accent ? S.accent.minW : c.minW, 62 + text + 18), h: n.accent ? S.accent.h : c.h };
  };
  const sizes = new Map(spec.nodes.map((n) => [n.id, sizeOf(n)]));

  // ---- columns
  const cols = [...new Set(spec.nodes.map((n) => n.col))].sort((a, b) => a - b);
  const colW = new Map(cols.map((c) => [c, Math.max(...spec.nodes.filter((n) => n.col === c).map((n) => sizes.get(n.id)!.w))]));
  const hasHub = (c: number) => spec.nodes.some((n) => n.col === c && n.kind === "hub");
  const colX = new Map<number, number>();
  let x = PAD;
  cols.forEach((c, i) => {
    colX.set(c, x);
    const next = cols[i + 1];
    x += colW.get(c)! + L.columnGap + (next !== undefined && (hasHub(c) || hasHub(next)) ? 56 : 0);
  });
  const contentRight = x - L.columnGap - (cols.length && hasHub(cols[cols.length - 1]) ? 0 : 0);

  // ---- rows
  let minTop = Infinity, maxBottom = -Infinity;
  for (const n of spec.nodes) {
    const h = sizes.get(n.id)!.h;
    minTop = Math.min(minTop, n.row * L.rowHeight - h / 2);
    maxBottom = Math.max(maxBottom, n.row * L.rowHeight + h / 2);
  }
  const yMain = PAD - minTop;
  const contentBottom = yMain + maxBottom;
  const hasFeedback = spec.edges.some((e) => e.type === "feedback");
  const laneY = contentBottom + L.lane;
  const bottom = hasFeedback ? laneY + 16 : contentBottom;
  const width = Math.round(contentRight + PAD);
  const height = Math.round(bottom + PAD);

  const boxes = new Map<string, Box>();
  for (const n of spec.nodes) {
    const { w: bw, h } = sizes.get(n.id)!;
    const w = n.kind === "hub" ? bw : colW.get(n.col)!;
    const cx = colX.get(n.col)! + (colW.get(n.col)! - w) / 2;
    boxes.set(n.id, { x: cx, y: yMain + n.row * L.rowHeight - h / 2, w, h });
  }

  // ---- drawing
  const font = (f: "sans" | "serif" | "mono") => `font-family="${esc(kit.fonts[f])}"`;
  const T = (txt: string, x: number, y: number, size: number, fill: string, o: { f?: "sans" | "serif" | "mono"; bold?: boolean; anchor?: string; ls?: number } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" ${font(o.f ?? "sans")} font-size="${size}" ${o.bold ? 'font-weight="700" ' : ""}${o.anchor ? `text-anchor="${o.anchor}" ` : ""}${o.ls ? `letter-spacing="${o.ls}" ` : ""}fill="${fill}">${esc(txt)}</text>`;
  const badge = (icon: string | undefined, color: string, x: number, y: number, size: number) => {
    const tile = `<rect x="${r1(x)}" y="${r1(y)}" width="${size}" height="${size}" rx="${r1(size * 0.2)}" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.5" stroke-width="1.2"/>`;
    if (!icon) return tile;
    const s = size * 0.5, k = s / 24;
    return tile + `<g transform="translate(${r1(x + (size - s) / 2)} ${r1(y + (size - s) / 2)}) scale(${r1(k * 100) / 100})" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</g>`;
  };

  const nodeSvg = (n: Node): string => {
    const b = boxes.get(n.id)!, color = tone(n);
    if (n.kind === "hub") {
      const cx = b.x + b.w / 2;
      let s = `<rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="${S.hub.radius}" fill="${C.card}" stroke="${color}" stroke-width="2"/>`;
      s += badge(n.icon, color, cx - S.hub.badge / 2, b.y + 10, S.hub.badge);
      if (n.eyebrow) s += T(n.eyebrow, cx, b.y + 81, 12, color, { f: "mono", anchor: "middle", ls: 1.5 });
      s += T(n.title, cx, b.y + 113, S.hub.title, C.title, { f: "serif", bold: true, anchor: "middle" });
      (n.chips ?? []).forEach((chip, i) => {
        const cxp = b.x + 18 + (i % 2) * (S.hub.chipW + 14), cyp = b.y + 126 + Math.floor(i / 2) * 24;
        s += `<rect x="${r1(cxp)}" y="${r1(cyp)}" width="${S.hub.chipW}" height="${S.hub.chipH}" rx="${S.hub.chipH / 2}" fill="${C.card}" stroke="${C.chipStroke}" stroke-width="1.2"/>`;
        s += T(chip, cxp + S.hub.chipW / 2, cyp + 14, 11, C.chipInk, { f: "mono", anchor: "middle" });
      });
      return s;
    }
    const c = S.card;
    let s = `<rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="${c.radius}" fill="${C.card}" stroke="${n.accent ? C.accent : C.cardStroke}" stroke-width="${n.accent ? 2 : 1.5}"/>`;
    s += badge(n.icon, color, b.x + 10, b.y + (b.h - c.badge) / 2, c.badge);
    const tx = b.x + 62;
    const lines = (n.eyebrow ? 1 : 0) + 1 + (n.sub ? 1 : 0);
    let y = b.y + (b.h - (lines === 3 ? 44 : lines === 2 ? 30 : 16)) / 2 + 9;
    if (n.eyebrow) { s += T(n.eyebrow, tx, y, c.eyebrow, color, { f: "mono", ls: 1 }); y += 19; }
    s += T(n.title, tx, y + (n.eyebrow ? 0 : 5), c.title, C.ink, { bold: true });
    if (n.sub) s += T(n.sub, tx, y + 16 + (n.eyebrow ? 0 : 5), c.sub, C.sub);
    return s;
  };

  // edges
  const R = 14;
  const edgePath = (e: Edge): { d: string; mid: [number, number] } => {
    const A = boxes.get(e.from)!, B = boxes.get(e.to)!;
    const feedback = e.type === "feedback";
    const exit = e.exit ?? (feedback ? "bottom" : "right");
    const enter = e.enter ?? (feedback ? "bottom" : "left");
    const [x1, y1] = port(A, exit), [x2, y2] = port(B, enter);
    if (exit === "bottom" && enter === "bottom") {
      const dir = x2 >= x1 ? 1 : -1;
      return { d: `M${r1(x1)} ${r1(y1)} V${r1(laneY - R)} Q${r1(x1)} ${r1(laneY)} ${r1(x1 + dir * R)} ${r1(laneY)} H${r1(x2 - dir * R)} Q${r1(x2)} ${r1(laneY)} ${r1(x2)} ${r1(laneY - R)} V${r1(y2)}`, mid: [(x1 + x2) / 2, laneY] };
    }
    if (exit === "right" && enter === "left") {
      if (Math.abs(y1 - y2) < 1) return { d: `M${r1(x1)} ${r1(y1)} H${r1(x2)}`, mid: [(x1 + x2) / 2, y1] };
      const dx = (x2 - x1) / 2;
      return { d: `M${r1(x1)} ${r1(y1)} C${r1(x1 + dx)} ${r1(y1)} ${r1(x2 - dx)} ${r1(y2)} ${r1(x2)} ${r1(y2)}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
    }
    if (exit === "right" && (enter === "bottom" || enter === "top")) {
      const up = y2 < y1 ? -1 : 1;
      return { d: `M${r1(x1)} ${r1(y1)} H${r1(x2 - R)} Q${r1(x2)} ${r1(y1)} ${r1(x2)} ${r1(y1 + up * R)} V${r1(y2)}`, mid: [(x1 + x2) / 2, y1] };
    }
    warnings.push(`Edge ${e.from} to ${e.to}: ${exit} to ${enter} is not a routed combination, drawn as a straight line.`);
    return { d: `M${r1(x1)} ${r1(y1)} L${r1(x2)} ${r1(y2)}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
  };

  const ids = new Set<string>();
  const uniq = (base: string) => { let id = base, k = 1; while (ids.has(id)) id = `${base}-${++k}`; ids.add(id); return id; };
  const groups: BuiltDiagram["groups"] = spec.steps.map((s, i) => ({
    id: `s${i + 1}`, name: s.name, notes: s.notes, ...(s.footnote ? { footnote: s.footnote } : {}), elements: [] as string[],
    color: Object.values(kit.tones)[i % Object.keys(kit.tones).length],
  }));

  let body = "";
  for (const n of spec.nodes) {
    const id = uniq(`n-${n.id}`);
    body += `<g id="${id}">${nodeSvg(n)}</g>\n`;
    groups[stepOf.get(n.id)!].elements.push(`g:${id}`);
  }
  const usedTypes = new Set<string>();
  for (const e of spec.edges) {
    usedTypes.add(e.type);
    const st = kit.edges[e.type];
    const { d, mid } = edgePath(e);
    const step = Math.max(stepOf.get(e.from)!, stepOf.get(e.to)!);
    const eid = uniq(`e-${e.from}-${e.to}`);
    body += `<g id="${eid}"><path d="${d}" fill="none" stroke="${st.color}" stroke-width="${st.width}" stroke-linecap="round" stroke-linejoin="round"${st.dash ? ` stroke-dasharray="${st.dash.join(" ")}"` : ""} marker-end="url(#ah-${e.type})"/></g>\n`;
    groups[step].elements.push(`g:${eid}`);
    if (e.label) {
      const lid = uniq(`l-${e.from}-${e.to}`), w = Math.round(estimate(e.label, 12, 0.6) + 26);
      body += `<g id="${lid}"><rect x="${r1(mid[0] - w / 2)}" y="${r1(mid[1] - 12)}" width="${w}" height="24" rx="12" fill="${C.card}" stroke="${st.color === C.line ? C.chipStroke : st.color}" stroke-width="1.2"/>${T(e.label, mid[0], mid[1] + 4.5, 12, C.chipInk, { f: "mono", anchor: "middle" })}</g>\n`;
      groups[step].elements.push(`g:${lid}`);
    }
  }
  // A step with no elements would be an empty step; every node puts something in its own, so this cannot happen.

  const markers = [...usedTypes].map((t) => `<marker id="ah-${t}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill="${kit.edges[t].color}"/></marker>`).join("");
  const defs = `<defs>${markers}</defs>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">\n${defs}\n${body}</svg>\n`;
  return { svg, defs, body, width, height, title: spec.title, groups, warnings };
}
