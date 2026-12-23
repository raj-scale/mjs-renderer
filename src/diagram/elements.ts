import type { DiagramStructure } from "../model/reveal";
import type { ElementKey } from "../model/presentation";

/** Edge and subgraph facts that are not in the SVG, taken from Mermaid's diagram database. */
export interface DbInfo {
  /** `text` and `stroke` (normal, dotted, thick) are read for diagram styles (Phase 50). */
  edges: { id: string; start: string; end: string; text?: string; stroke?: string }[];
  subgraphs: { id: string; nodes: string[] }[];
  /** Node text, Mermaid's shape name (`square`, `diamond`, `cylinder`, ...) and `:::` classes, in source order (Phase 50). */
  nodes?: { id: string; text: string; shape: string; classes: string[] }[];
}

export type ElementKind = "node" | "edge" | "subgraph";

export interface DiagramElement {
  key: ElementKey;
  kind: ElementKind;
  /** DOM elements that are hidden or shown together (e.g. an edge path and its label). */
  els: SVGElement[];
}

export interface DiagramIndex {
  elements: Map<ElementKey, DiagramElement>;
  structure: DiagramStructure;
  /** Readable names for elements whose keys say little (SVG units). Mermaid keys describe themselves. */
  labels?: Map<ElementKey, string>;
  /** The drawing area in diagram units, when labels should stay inside it (SVG). */
  bounds?: { left: number; top: number; right: number; bottom: number };
}

/**
 * Maps a rendered flowchart SVG to element keys.
 * Mermaid 12.1.0: nodes `<renderId>-flowchart-<id>-<n>`, edges `.edgePaths > path[data-id]`
 * with labels in `g.edgeLabel > g.label[data-id]`, clusters `<renderId>-<id>`.
 */
export function buildIndex(svg: SVGElement, renderId: string, db: DbInfo): DiagramIndex {
  const elements = new Map<ElementKey, DiagramElement>();
  const add = (key: ElementKey, kind: ElementKind, el: SVGElement) => {
    const e = elements.get(key);
    if (e) e.els.push(el);
    else elements.set(key, { key, kind, els: [el] });
  };

  const nodePrefix = `${renderId}-flowchart-`;
  svg.querySelectorAll<SVGElement>("g.node").forEach((el) => {
    if (!el.id.startsWith(nodePrefix)) return;
    add(`n:${el.id.slice(nodePrefix.length).replace(/-\d+$/, "")}`, "node", el);
  });

  svg.querySelectorAll<SVGElement>(".edgePaths > path[data-id]").forEach((el) => {
    add(`e:${el.getAttribute("data-id")}`, "edge", el);
  });
  svg.querySelectorAll<SVGElement>("g.edgeLabel > g.label[data-id]").forEach((el) => {
    const key = `e:${el.getAttribute("data-id")}`;
    const target = el.closest<SVGElement>("g.edgeLabel") ?? el;
    if (elements.has(key)) elements.get(key)!.els.push(target);
  });

  const clusterPrefix = `${renderId}-`;
  svg.querySelectorAll<SVGElement>("g.cluster").forEach((el) => {
    if (el.id.startsWith(clusterPrefix)) add(`s:${el.id.slice(clusterPrefix.length)}`, "subgraph", el);
  });

  const structure: DiagramStructure = { edges: new Map(), subgraphs: new Map() };
  for (const e of db.edges) {
    const key = `e:${e.id}`;
    if (elements.has(key)) structure.edges.set(key, { from: nodeOrSubgraphKey(e.start, db), to: nodeOrSubgraphKey(e.end, db) });
  }
  for (const s of db.subgraphs) {
    const key = `s:${s.id}`;
    if (elements.has(key)) structure.subgraphs.set(key, s.nodes.map((n) => nodeOrSubgraphKey(n, db)));
  }
  return { elements, structure };
}

const nodeOrSubgraphKey = (id: string, db: DbInfo): ElementKey =>
  db.subgraphs.some((s) => s.id === id) ? `s:${id}` : `n:${id}`;
