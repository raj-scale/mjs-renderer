import { describe, expect, it } from "vitest";
import { loadFixture, sampleMeta } from "./helpers";
import { applyVisibility } from "../src/diagram/apply";
import { visibleKeys, orderWarnings } from "../src/model/reveal";
import { reconcile } from "../src/model/reconcile";

describe("element index (Mermaid 12.1.0 fixtures)", () => {
  it("finds all nodes and edges of the sample", () => {
    const { index } = loadFixture("sample");
    const keys = [...index.elements.keys()].sort();
    expect(keys).toEqual(
      [
        ..."ABCDEFGHI".split("").map((c) => `n:${c}`),
        ..."A_B B_C C_D C_E E_B D_F F_G F_H H_E G_I".split(" ").map((c) => `e:L_${c}_0`),
      ].sort(),
    );
  });

  it("hides an edge label together with its edge", () => {
    const { index } = loadFixture("sample");
    const edge = index.elements.get("e:L_C_D_0")!;
    expect(edge.els).toHaveLength(2);
    expect(edge.els.some((e) => e.classList.contains("edgeLabel"))).toBe(true);
    expect(index.elements.get("e:L_A_B_0")!.els).toHaveLength(1);
  });

  it("handles parallel edges, hyphens, underscores, and nested subgraphs", () => {
    const { index, svg } = loadFixture("complex");
    for (const k of ["e:L_C_D_0", "e:L_C_D_2", "n:node-1", "n:my_node", "e:L_node-1_my_node_0", "s:S1", "s:S2", "s:S3"]) {
      expect(index.elements.has(k), k).toBe(true);
    }
    expect(index.elements.get("n:node-1")!.els[0].id).toBe("fx-flowchart-node-1-16");
    expect(svg).toBeTruthy();
  });

  it("reads edge endpoints and subgraph children from the db info", () => {
    const { index } = loadFixture("complex");
    expect(index.structure.edges.get("e:L_node-1_my_node_0")).toEqual({ from: "n:node-1", to: "n:my_node" });
    expect(index.structure.subgraphs.get("s:S2")!.sort()).toEqual(["n:Z", "s:S3"]);
  });

  it("the Thoughts.md grouping covers the sample exactly and is playable with no order warnings", () => {
    const { index } = loadFixture("sample");
    const meta = sampleMeta();
    const r = reconcile(meta, new Set(index.elements.keys()));
    expect(r).toEqual({ impacted: [], ungrouped: [], playable: true });
    expect(orderWarnings(meta, index.structure)).toEqual([]);
  });

  it("warns when an edge is revealed before its endpoint", () => {
    const { index } = loadFixture("sample");
    const meta = sampleMeta();
    [meta.groups[0], meta.groups[7]] = [meta.groups[7], meta.groups[0]]; // End group first
    const w = orderWarnings(meta, index.structure);
    expect(w.some((x) => x.element === "e:L_G_I_0" && x.dependsOn === "n:G")).toBe(true);
  });

  it("applies cumulative visibility without removing anything from the DOM", () => {
    const { index, svg } = loadFixture("sample");
    const meta = sampleMeta();
    const before = svg.querySelectorAll("*").length;
    applyVisibility(index, visibleKeys(meta, 3), "instant");
    const opacity = (k: string) => index.elements.get(k)!.els[0].style.opacity;
    expect(opacity("n:A")).toBe("1"); // group 1
    expect(opacity("n:C")).toBe("1"); // group 2
    expect(opacity("n:D")).toBe("1"); // group 5 (3rd step)
    expect(opacity("n:E")).toBe("0"); // group 3 is the 4th step
    expect(index.elements.get("e:L_C_D_0")!.els.every((e) => e.style.opacity === "1")).toBe(true);
    expect(svg.querySelectorAll("*").length).toBe(before);
    applyVisibility(index, new Set(), "animated", true);
    expect(opacity("n:E")).toBe("1");
    expect(index.elements.get("n:E")!.els[0].style.transition).toContain("opacity");
  });
});
