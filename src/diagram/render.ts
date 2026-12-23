import mermaid from "mermaid";
import { stripComments } from "./stripComments";
import { friendlyError } from "./errors";
import { applyLayout, type Layout } from "./direction";
import type { DiagramIndex } from "./elements";
import { findMermaidExtractor, MERMAID_EXTRACTORS, type Capabilities } from "./sources";
import { renderSvg } from "./svg/render";
import type { SourceKind } from "../model/presentation";
import type { Theme } from "../model/style/theme";
import { classify, optionsFromMapping } from "../model/style/classify";
import { applyDiagramStyle, styleInitDirective } from "./style/apply";
import type { DbInfo } from "./elements";

const MAX_EDGES = 2000;
const MAX_TEXT_SIZE = 250_000;

let initialized = false;
let seq = 0;

/** A rendered diagram, whatever kind it came from. The views build the element index from the SVG they inline. */
export interface Rendered {
  svg: string;
  capabilities: Capabilities;
  /** Things the importer changed or removed (SVG only), in plain words. */
  warnings?: string[];
  /** Maps the SVG as inlined by a view (it may be one of several copies) to element keys. */
  buildIndex(svg: SVGElement): DiagramIndex;
  /**
   * Paints one inlined copy with the diagram style the render was asked for (Phase 50). Call it after `buildIndex`, with an
   * id that is unique on the page. Absent for plain Mermaid and for SVG sources.
   */
  styled?(svg: SVGElement, index: DiagramIndex, uid: string): void;
}

let queue: Promise<unknown> = Promise.resolve();

/** Mermaid keeps global state while rendering, so renders run one at a time. */
export function renderDiagram(source: string, layout: Layout = "written", kind: SourceKind = "mermaid", style: Theme | null = null): Promise<Rendered> {
  if (kind === "svg") {
    try {
      return Promise.resolve(renderSvg(source)); // no shared state, so no queue
    } catch (e) {
      return Promise.reject(e);
    }
  }
  const run = queue.then(() => renderNow(source, layout, style));
  queue = run.catch(() => undefined);
  return run;
}

/** Renders Mermaid source with the extractor for its diagram type. Throws a readable Error for invalid or unsupported source. */
async function renderNow(source: string, layout: Layout, style: Theme | null): Promise<Rendered> {
  if (!initialized) {
    // Mermaid's defaults (500 edges, 50k characters) are a hard wall for large diagrams; local use can afford more.
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", maxEdges: MAX_EDGES, maxTextSize: MAX_TEXT_SIZE });
    initialized = true;
  }
  const stripped = stripComments(source);
  const parse = async (text: string) => {
    try {
      return await mermaid.mermaidAPI.getDiagramFromText(text);
    } catch (e) {
      throw new Error(friendlyError(source, e));
    }
  };
  let diagram = await parse(stripped);
  const extractor = findMermaidExtractor(diagram.type);
  if (!extractor) {
    const names = MERMAID_EXTRACTORS.map((x) => x.id).join(", ");
    throw new Error(`Diagram type "${diagram.type}" is not supported yet. Supported: ${names}.`);
  }
  let text = stripped;
  if (extractor.capabilities.flip && layout !== "written") {
    text = applyLayout(stripped, layout);
    diagram = await parse(text); // the element ids do not change, but the database is read from the flipped source
  }
  const renderId = `dp${seq++}`;
  let svg: string;
  try {
    // the style's directive makes Mermaid measure text in the style's font and spacing; it is added last so it never disturbs the header
    ({ svg } = await mermaid.render(renderId, style ? styleInitDirective(style) + text : text));
  } finally {
    document.getElementById(`d${renderId}`)?.remove(); // Mermaid leaves its scratch element behind on errors
  }
  const db = extractor.readDb(diagram.db);
  const info = db as DbInfo;
  return {
    svg,
    capabilities: extractor.capabilities,
    buildIndex: (el) => extractor.buildIndex(el, renderId, db),
    ...(style && info.nodes ? { styled: (el: SVGElement, index: DiagramIndex, uid: string) => applyDiagramStyle(el, index, classify({ nodes: info.nodes!, edges: info.edges, subgraphs: info.subgraphs }, optionsFromMapping(style.mapping)), style, { uid }) } : {}),
  };
}
