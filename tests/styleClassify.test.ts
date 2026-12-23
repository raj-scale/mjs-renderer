import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classify, optionsFromMapping, shapeOf, splitLines, type GraphIn } from "../src/model/style/classify";
import { loadBundledTheme } from "../src/model/style/themes";

const fixture = (name: string): GraphIn => JSON.parse(readFileSync(`tests/fixtures/${name}.db.json`, "utf8"));
const opts = optionsFromMapping(loadBundledTheme("modern-dark-lime").theme.mapping);
const g = (nodes: string, edges: string): GraphIn => ({
  nodes: nodes.split(" ").map((s) => { const [id, shape = "square"] = s.split(":"); return { id, text: id, shape, classes: [] }; }),
  edges: edges ? edges.split(" ").map((s, i) => { const [a, b] = s.split(">"); return { id: `L_${a}_${b}_${i}`, start: a, end: b }; }) : [],
  subgraphs: [],
});
const roles = (c: ReturnType<typeof classify>) => Object.fromEntries([...c.nodes].map(([k, v]) => [k.slice(2), v.role]));

describe("fixture B (decision flow)", () => {
  const c = classify(fixture("fixture-decision"), opts);
  it("finds one start, six questions, six rejects and one end", () => {
    const r = roles(c);
    expect(r.IN).toBe("start");
    expect(["R1", "R2", "R3", "R4", "R5", "R6"].map((id) => r[id])).toEqual(Array(6).fill("question"));
    expect(["D1", "D2", "D3", "D4", "D5", "D6"].map((id) => r[id])).toEqual(Array(6).fill("reject"));
    expect(r.K).toBe("end");
    expect([...c.nodes.values()].filter((n) => n.role === "reject")).toHaveLength(6);
  });
  it("runs the spine from the start to the kept terminal", () => {
    expect(c.spine).toEqual(["n:IN", "n:R1", "n:R2", "n:R3", "n:R4", "n:R5", "n:R6", "n:K"]);
  });
  it("colours edges by where they lead, not by YES or NO", () => {
    const e = (id: string) => c.edges.get(`e:${id}`)!;
    expect(e("L_R1_D1_0")).toMatchObject({ tone: "reject", chip: "YES", onSpine: false });
    expect(e("L_R1_R2_0")).toMatchObject({ tone: "go", chip: "NO", onSpine: true });
    expect(e("L_R6_D6_0")).toMatchObject({ tone: "reject", chip: "NO" });
    expect(e("L_R6_K_0")).toMatchObject({ tone: "go", chip: "YES" });
    expect(e("L_IN_R1_0")).toMatchObject({ tone: "go" });
    expect([...c.edges.values()].filter((x) => x.tone === "reject")).toHaveLength(6);
    expect([...c.edges.values()].filter((x) => x.back)).toHaveLength(0);
  });
  it("puts nodes in their subgraph and splits labels", () => {
    expect(c.nodes.get("n:R1")!.group).toBe("P1");
    expect(c.nodes.get("n:D6")!.group).toBe("P3");
    expect(c.nodes.get("n:IN")!.group).toBeUndefined();
    expect(c.nodes.get("n:R5")!.lines).toEqual(["Almost the same words", "as a call already kept?", "(similarity above 0.95)"]);
    expect(c.nodes.get("n:D6")!.lines).toEqual(["over_quota", "− 104"]);
  });
});

describe("fixture A (funnel)", () => {
  it("makes a chain with no rejects, a start and a spine through every node", () => {
    const c = classify(fixture("fixture-funnel"), opts);
    expect(c.nodes.get("n:C")!.role).toBe("start");
    expect(c.spine).toEqual(["n:C", "n:A", "n:B", "n:D", "n:E", "n:F", "n:K", "n:S"]);
    expect([...c.edges.values()].every((e) => e.tone === "go")).toBe(true);
    expect(c.edges.get("e:L_C_A_0")!.label).toBe("− 9 abandoned"); // not a chip
    expect(c.edges.get("e:L_C_A_0")!.chip).toBeUndefined();
  });
});

describe("rules", () => {
  it("shape names map to the spec's shapes and unknown ones fall back to rect", () => {
    expect(["square", "diamond", "lean_left", "inv_trapezoid", "odd", "hexagon", "weird"].map(shapeOf)).toEqual(["rect", "rhombus", "parallelogram", "trapezoid", "asymmetric", "hexagon", "rect"]);
    expect(splitLines("a<br>b<br/>c\\nd")).toEqual(["a", "b", "c", "d"]);
  });

  it("marks the edge that closes a cycle as a back edge, neutral, off the spine", () => {
    const c = classify(g("A B C:cylinder", "A>B B>C C>B"), opts);
    expect(c.edges.get("e:L_C_B_2")).toMatchObject({ back: true, tone: "neutral", onSpine: false });
    expect(c.edges.get("e:L_A_B_0")!.back).toBe(false);
    expect(c.spine).toEqual(["n:A", "n:B", "n:C"]);
  });

  it("takes the first node as start when everything is in a cycle, and treats a self loop as a back edge", () => {
    const c = classify(g("A B", "A>B B>A A>A"), opts);
    expect(c.nodes.get("n:A")!.role).toBe("start");
    expect(c.edges.get("e:L_B_A_1")!.back).toBe(true);
    expect(c.edges.get("e:L_A_A_2")!.back).toBe(true);
  });

  it("prefers the longest path, and the earlier one on a tie", () => {
    const longer = classify(g("S A B E:stadium", "S>E S>A A>B B>E"), opts);
    expect(longer.spine).toEqual(["n:S", "n:A", "n:B", "n:E"]);
    const tie = classify(g("S A B E:stadium", "S>A S>B A>E B>E"), opts);
    expect(tie.spine).toEqual(["n:S", "n:A", "n:E"]);
  });

  it("calls a plain leaf under a question a reject, but not one under a step", () => {
    const c = classify(g("S Q:diamond X Y T:stadium", "S>Q Q>X Q>T S>Y"), opts);
    expect(roles(c)).toMatchObject({ X: "reject", Y: "step", T: "end" });
  });

  it("applies :::classes through classMap, and hints beat every rule", () => {
    const graph = g("S A B", "S>A A>B");
    graph.nodes[2].classes = ["reject"];
    graph.nodes[1].classes = ["eval"];
    const c = classify(graph, { ...opts, nodeHints: { S: { role: "step" } }, edgeHints: { L_A_B_1: { tone: "keep", chip: "OK" } } });
    expect(c.nodes.get("n:B")!.role).toBe("reject");
    expect(c.nodes.get("n:A")!.tone).toBe("eval");
    expect(c.nodes.get("n:S")!.role).toBe("step");
    expect(c.edges.get("e:L_A_B_1")).toMatchObject({ tone: "keep", chip: "OK" });
  });

  it("resolves edges to and from a subgraph to its entry and exit nodes", () => {
    const graph = g("S X Y T", "S>G X>Y G>T");
    graph.edges[0].end = "G";
    graph.edges[2].start = "G";
    graph.subgraphs = [{ id: "G", nodes: ["Y", "X"] }];
    const c = classify(graph, opts);
    expect(c.edges.get("e:L_S_G_0")).toMatchObject({ from: "S", to: "X" });
    expect(c.edges.get("e:L_G_T_2")).toMatchObject({ from: "Y", to: "T" });
    expect(c.nodes.get("n:X")!.group).toBe("G");
  });

  it("handles an empty graph, and edge labels in other cases and chip rules", () => {
    expect(classify({ nodes: [], edges: [], subgraphs: [] }).spine).toEqual([]);
    const graph = g("A B", "A>B");
    graph.edges[0].text = "yes";
    expect(classify(graph, opts).edges.get("e:L_A_B_0")!.chip).toBe("YES");
    expect(classify(graph, { ...opts, chipCase: "none" }).edges.get("e:L_A_B_0")!.chip).toBe("yes");
  });
});
