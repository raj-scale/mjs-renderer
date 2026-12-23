import { buildIndex, type DbInfo, type DiagramIndex } from "./elements";

/**
 * What a kind of diagram supports. The screens ask these instead of assuming a flowchart, so a diagram that cannot
 * do something simply does not offer it. Phase 19.
 */
export interface Capabilities {
  /** The layout direction can be rewritten at render time (the Layout switch on the control screen). */
  flip: boolean;
  /** Nodes can be dragged on the control screen, with the arrows attached to them re-routed (E5-S13). */
  reposition: boolean;
}

/** One Mermaid diagram type. Adding a type means adding one of these to `MERMAID_EXTRACTORS`. */
export interface MermaidExtractor {
  /** Short name used in messages, e.g. "flowchart". */
  id: string;
  /** True for Mermaid's detected type string, e.g. "flowchart-v2". */
  matches(type: string): boolean;
  capabilities: Capabilities;
  /** Copies what the SVG lacks out of Mermaid's internal diagram database (undocumented, hence the pinned version). */
  readDb(db: unknown): unknown;
  /** Maps the rendered SVG to element keys, using the facts from `readDb`. */
  buildIndex(svg: SVGElement, renderId: string, db: unknown): DiagramIndex;
}

export const flowchartExtractor: MermaidExtractor = {
  id: "flowchart",
  matches: (type) => type.startsWith("flowchart"),
  capabilities: { flip: true, reposition: true },
  readDb(raw) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = raw as any;
    const info: DbInfo = {
      edges: db
        .getEdges()
        .map((e: { id: string; start: string; end: string; text?: string; stroke?: string }) => ({ id: e.id, start: e.start, end: e.end, text: e.text ?? "", stroke: e.stroke ?? "normal" })),
      subgraphs: db.getSubGraphs().map((s: { id: string; nodes: string[] }) => ({ id: s.id, nodes: s.nodes })),
      nodes: [...db.getVertices().values()].map((v: { id: string; text?: string; type?: string; classes?: string[] }) => ({
        id: v.id,
        text: v.text ?? "",
        shape: v.type ?? "square",
        classes: v.classes ?? [],
      })),
    };
    return info;
  },
  buildIndex: (svg, renderId, db) => buildIndex(svg, renderId, db as DbInfo),
};

export const MERMAID_EXTRACTORS: readonly MermaidExtractor[] = [flowchartExtractor];

export const findMermaidExtractor = (type: string): MermaidExtractor | undefined => MERMAID_EXTRACTORS.find((x) => x.matches(type));

/** Used while nothing has rendered yet, so the controls do not flicker in and out. */
export const DEFAULT_CAPABILITIES: Capabilities = flowchartExtractor.capabilities;
