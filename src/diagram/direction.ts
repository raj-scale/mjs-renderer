/** How the diagram is laid out on the player screens. "written" keeps the direction in the source. */
export type Layout = "written" | "vertical" | "horizontal";

export const LAYOUTS: readonly Layout[] = ["written", "vertical", "horizontal"];

// The header line: `flowchart TD`, `graph LR;`, `flowchart-elk RL`, or just `flowchart`.
const HEADER = /^(\s*(?:flowchart(?:-elk)?|graph))(?:[ \t]+(TB|TD|BT|RL|LR))?(?=[ \t;]|$)/;

const headerIndex = (lines: string[]) => lines.findIndex((l) => HEADER.test(l));

/** The direction the source is written in, as "vertical" or "horizontal". A header without a direction is vertical. */
export function writtenLayout(source: string): "vertical" | "horizontal" {
  const lines = source.split("\n");
  const m = HEADER.exec(lines[headerIndex(lines)] ?? "");
  return m?.[2] === "LR" || m?.[2] === "RL" ? "horizontal" : "vertical";
}

/**
 * Rewrites the flowchart direction on the header line: vertical is top-down (TD), horizontal is left-to-right (LR).
 * Only the header changes, so element ids, subgraph `direction` lines, and everything else stay as written.
 */
export function applyLayout(source: string, layout: Layout): string {
  if (layout === "written") return source;
  const lines = source.split("\n");
  const i = headerIndex(lines);
  if (i < 0) return source;
  const dir = layout === "vertical" ? "TD" : "LR";
  lines[i] = lines[i].replace(HEADER, `$1 ${dir}`);
  return lines.join("\n");
}
