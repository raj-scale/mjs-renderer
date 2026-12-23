import { describe, expect, it } from "vitest";
import { DEFAULT_CAPABILITIES, findMermaidExtractor, flowchartExtractor, MERMAID_EXTRACTORS } from "../src/diagram/sources";
import { emptyMeta, parseMeta } from "../src/model/presentation";

describe("diagram sources (Phase 19)", () => {
  it("recognises Mermaid's flowchart types and nothing else yet", () => {
    for (const t of ["flowchart", "flowchart-v2", "flowchart-elk"]) expect(findMermaidExtractor(t)).toBe(flowchartExtractor);
    for (const t of ["sequence", "stateDiagram", "er", "class"]) expect(findMermaidExtractor(t)).toBeUndefined();
  });

  it("flowcharts keep every capability they had before the seam", () => {
    expect(flowchartExtractor.capabilities).toEqual({ flip: true, reposition: true });
    expect(DEFAULT_CAPABILITIES).toEqual(flowchartExtractor.capabilities);
  });

  it("registers each extractor once, with a distinct id", () => {
    const ids = MERMAID_EXTRACTORS.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reads edges and subgraphs from Mermaid's database", () => {
    const db = {
      getEdges: () => [{ id: "L_A_B_0", start: "A", end: "B", text: "yes", stroke: "dotted", length: "ignored" }],
      getSubGraphs: () => [{ id: "S1", nodes: ["A", "B"], title: "ignored" }],
      getVertices: () => new Map([["A", { id: "A", text: "a", type: "diamond", classes: ["keep"], styles: "ignored" }]]),
    };
    expect(flowchartExtractor.readDb(db)).toEqual({
      edges: [{ id: "L_A_B_0", start: "A", end: "B", text: "yes", stroke: "dotted" }],
      subgraphs: [{ id: "S1", nodes: ["A", "B"] }],
      nodes: [{ id: "A", text: "a", shape: "diamond", classes: ["keep"] }],
    });
  });
});

describe("Meta.source", () => {
  it("is absent in existing files and in new ones", () => {
    expect(emptyMeta().source).toBeUndefined();
    const old = JSON.stringify(emptyMeta());
    expect(parseMeta(old).source).toBeUndefined();
    expect(JSON.stringify(parseMeta(old))).not.toContain("source");
  });

  it("accepts mermaid and svg and rejects other kinds", () => {
    expect(parseMeta(JSON.stringify({ ...emptyMeta(), source: "mermaid" })).source).toBe("mermaid");
    expect(parseMeta(JSON.stringify({ ...emptyMeta(), source: "svg", diagramType: "svg" })).source).toBe("svg");
    expect(() => parseMeta(JSON.stringify({ ...emptyMeta(), source: "png" }))).toThrow();
  });
});
