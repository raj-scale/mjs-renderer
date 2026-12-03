import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { MAX_DEPTH, MAX_NODES, accepts, addSubgroup, allEffects, allElements, allProps, deleteNode, findNode, locate, moveItem, moveNode, moveSubtree, numbering, removeItem, renameNode, scheduleEffects, setNodeTiming, treeProblem, type Container } from "../src/model/tree";
import { createGroup, emptyMeta, moveElementsToGroup, parseMeta, removeElementsFromGroup, type Meta } from "../src/model/presentation";
import { effectState, effectsAt, effectProblems, type Effect, type Prop } from "../src/model/effects";
import { reconcile, remapKeys } from "../src/model/reconcile";
import { visibleKeys } from "../src/model/reveal";

const fx = (id: string, type: Effect["type"], target: string, over: Partial<Effect> = {}): Effect => ({ id, type, target, timing: "with", delay: 0, duration: 1, ...over });
const text = (id: string): Prop => ({ id, kind: "text", text: id, x: 0, y: 0, fontSize: 20, color: "#111827" });

/** Group 1 "g1" (elements A, B; one prop p0; an effects subgroup "fxs" with p1, p2 and a nested elements subgroup "deep"), group 2 "g2". */
function sample(): Meta {
  let m = createGroup(createGroup(emptyMeta(), "One", ["n:A", "n:B"], "g1"), "Two", ["n:C"], "g2");
  m = { ...m, props: [text("p0"), text("p1"), text("p2"), text("p3")] };
  m = addSubgroup(m, "g1", { id: "fxs", name: "Intro effects", kind: "effects" });
  m = addSubgroup(m, "fxs", { id: "deep", name: "Deep", kind: "elements" });
  m = moveItem(m, { t: "prop", id: "p1" }, "fxs");
  m = moveItem(m, { t: "prop", id: "p2" }, "fxs");
  m = moveItem(m, { t: "prop", id: "p0" }, "g1");
  m = moveItem(m, { t: "element", key: "n:D" }, "deep"); // not in the tree yet: becomes a member
  return m;
}

describe("numbering", () => {
  it("numbers items by position: elements, then props, then subgroups, four numbers deep", () => {
    const m = sample();
    const n = numbering(m);
    expect(n.nodes.get("g1")).toBe("1");
    expect(n.nodes.get("g2")).toBe("2");
    expect(n.elements.get("n:A")).toBe("1.1");
    expect(n.elements.get("n:B")).toBe("1.2");
    expect(n.props.get("p0")).toBe("1.3");
    expect(n.nodes.get("fxs")).toBe("1.4");
    expect(n.props.get("p1")).toBe("1.4.1");
    expect(n.props.get("p2")).toBe("1.4.2");
    expect(n.nodes.get("deep")).toBe("1.4.3");
    expect(n.elements.get("n:D")).toBe("1.4.3.1");
    expect(n.elements.get("n:C")).toBe("2.1");
  });

  it("renumbers when things move, and when groups are reordered", () => {
    let m = sample();
    m = moveItem(m, { t: "prop", id: "p2" }, "fxs", 0); // p2 now first of fxs
    expect(numbering(m).props.get("p2")).toBe("1.4.1");
    expect(numbering(m).props.get("p1")).toBe("1.4.2");
    m = { ...m, groups: [m.groups[1], m.groups[0]] };
    expect(numbering(m).nodes.get("g1")).toBe("2");
    expect(numbering(m).props.get("p1")).toBe("2.4.2");
  });
});

describe("structure rules", () => {
  it("refuses to nest deeper than four numbers", () => {
    let m = sample(); // g1 > fxs > deep is three
    m = addSubgroup(m, "deep", { id: "d4", name: "d4", kind: "elements" }); // 1.4.3.1 is the fourth number: allowed
    expect(findNode(m, "d4")).not.toBeNull();
    const refused = addSubgroup(m, "d4", { id: "d5", name: "d5", kind: "elements" });
    expect(refused).toBe(m);
    expect(MAX_DEPTH).toBe(4);
  });

  it("refuses a repeated id, and a missing parent", () => {
    const m = sample();
    expect(addSubgroup(m, "g1", { id: "fxs", name: "x", kind: "elements" })).toBe(m);
    expect(addSubgroup(m, "nope", { id: "z", name: "x", kind: "elements" })).toBe(m);
  });

  it("a plain subgroup takes elements only, an effect subgroup takes props only, a group takes both", () => {
    const m = sample();
    const deep = findNode(m, "deep")!.node, fxs = findNode(m, "fxs")!.node, g = findNode(m, "g1")!.node;
    expect([accepts(deep, { t: "element", key: "x" }), accepts(deep, { t: "prop", id: "x" })]).toEqual([true, false]);
    expect([accepts(fxs, { t: "element", key: "x" }), accepts(fxs, { t: "prop", id: "x" })]).toEqual([false, true]);
    expect([accepts(g, { t: "element", key: "x" }), accepts(g, { t: "prop", id: "x" })]).toEqual([true, true]);
    expect(moveItem(m, { t: "element", key: "n:A" }, "fxs")).toBe(m);
    expect(moveItem(m, { t: "prop", id: "p3" }, "deep")).toBe(m);
  });

  it("an item belongs to one place: moving takes it out of where it was, and the group's whole tree is searched", () => {
    let m = sample();
    m = moveItem(m, { t: "element", key: "n:A" }, "deep");
    expect(allElements(findNode(m, "g1")!.node).filter((k) => k === "n:A")).toHaveLength(1);
    expect(findNode(m, "g1")!.node.elements).toEqual(["n:B"]);
    expect(locate(m, { t: "element", key: "n:A" }).owner).toEqual(["g1", "fxs", "deep"]);
    m = moveElementsToGroup(m, "g2", ["n:A"]); // the older group operations take it out of a subgroup too
    expect(findNode(m, "deep")!.node.elements).toEqual(["n:D"]);
    expect(findNode(m, "g2")!.node.elements).toEqual(["n:C", "n:A"]);
  });

  it("deleting a subgroup keeps what it held: it goes to the parent, or the nearest ancestor that can hold it", () => {
    let m = sample();
    m = { ...m, groups: m.groups.map((g) => (g.id === "g1" ? { ...g } : g)) };
    m = { ...m, groups: m.groups.map((g) => g) };
    const withEffect = { ...m, groups: m.groups.map((g) => ({ ...g, children: g.children?.map((c) => (c.id === "fxs" ? { ...c, effects: [fx("e1", "show", "p1")] } : c)) })) } as Meta;
    const r = deleteNode(withEffect, "fxs"); // fxs held props p1, p2, an effect, and the subgroup "deep" (which holds n:D)
    expect(findNode(r, "fxs")).toBeNull();
    const g1 = findNode(r, "g1")!.node;
    expect(g1.props).toEqual(["p0", "p1", "p2"]);
    expect(g1.effects!.map((e) => e.id)).toEqual(["e1"]);
    expect(g1.children!.map((c) => c.id)).toEqual(["deep"]);
    expect(findNode(r, "deep")!.node.elements).toEqual(["n:D"]);
    // deleting "deep" from under the effect subgroup: its element cannot live in an effect subgroup, so it goes up to the group
    const r2 = deleteNode(m, "deep");
    expect(findNode(r2, "g1")!.node.elements).toEqual(["n:A", "n:B", "n:D"]);
    expect(deleteNode(m, "g1")).toBe(m); // a top-level group is deleted with deleteGroup
  });

  it("moves a subgroup among its siblings and under another node, but not into itself or too deep", () => {
    let m = sample();
    m = addSubgroup(m, "g1", { id: "second", name: "Second", kind: "elements" });
    m = moveNode(m, "second", -1);
    expect(findNode(m, "g1")!.node.children!.map((c) => c.id)).toEqual(["second", "fxs"]);
    expect(moveNode(m, "second", -1)).toBe(m);
    expect(moveSubtree(m, "fxs", "fxs")).toBe(m);
    expect(moveSubtree(m, "fxs", "deep")).toBe(m); // into its own descendant
    expect(moveSubtree(m, "fxs", "g2")).not.toBe(m);
    const moved = moveSubtree(m, "fxs", "g2");
    expect(findNode(moved, "g2")!.node.children!.map((c) => c.id)).toEqual(["fxs"]);
    expect(numbering(moved).props.get("p1")).toBe("2.2.1");
    // fxs holds fxs > deep: height 2; under a node at level 3 it would reach 5
    const deepTarget = addSubgroup(addSubgroup(m, "second", { id: "s2", name: "s2", kind: "elements" }), "s2", { id: "s3", name: "s3", kind: "elements" });
    expect(moveSubtree(deepTarget, "fxs", "s2")).toBe(deepTarget);
  });

  it("renames, and sets timing on a subgroup but not on a group", () => {
    let m = renameNode(sample(), "fxs", "Renamed");
    expect(findNode(m, "fxs")!.node.name).toBe("Renamed");
    m = setNodeTiming(m, "fxs", { timing: "after", delay: 1.5 });
    expect(findNode(m, "fxs")!.node).toMatchObject({ timing: "after", delay: 1.5 });
    m = setNodeTiming(m, "fxs", { timing: "with", delay: 0 });
    expect(findNode(m, "fxs")!.node.timing).toBeUndefined();
    expect(findNode(m, "fxs")!.node.delay).toBeUndefined();
    const g = sample();
    expect(setNodeTiming(g, "g1", { delay: 2 })).toBe(g);
  });

  it("removeElementsFromGroup takes an element out of a subgroup, and only of the named group", () => {
    const m = removeElementsFromGroup(sample(), "g1", ["n:D", "n:C"]);
    expect(allElements(findNode(m, "g1")!.node)).toEqual(["n:A", "n:B"]);
    expect(findNode(m, "g2")!.node.elements).toEqual(["n:C"]); // not in g1, so it stays
  });
});

describe("what the tree means for the rest of the model", () => {
  it("elements in subgroups are revealed with their group and count as grouped", () => {
    const m = sample();
    expect([...visibleKeys(m, 1)].sort()).toEqual(["n:A", "n:B", "n:D"]);
    expect([...visibleKeys(m, 2)].sort()).toEqual(["n:A", "n:B", "n:C", "n:D"]);
    const r = reconcile(m, new Set(["n:A", "n:B", "n:C", "n:D", "n:E"]));
    expect(r.ungrouped).toEqual(["n:E"]);
    expect(reconcile(m, new Set(["n:A", "n:B", "n:C"])).impacted).toEqual([{ groupId: "g1", missing: ["n:D"] }]);
  });

  it("remapKeys renames elements inside subgroups", () => {
    const r = remapKeys(sample(), new Map([["n:D", "n:D2"], ["n:A", "n:A2"]]));
    expect(findNode(r, "deep")!.node.elements).toEqual(["n:D2"]);
    expect(findNode(r, "g1")!.node.elements).toEqual(["n:A2", "n:B"]);
  });

  it("locate finds the owner and the effects that refer to an item, with the ancestors on the way", () => {
    let m = sample();
    m = { ...m, groups: m.groups.map((g) => (g.id === "g2" ? { ...g, effects: [fx("hide-a", "hide", "n:A")] } : g)) };
    m = updateEffects(m, "deep", [fx("e-in-deep", "hide", "n:A")]);
    const loc = locate(m, { t: "element", key: "n:A" });
    expect(loc.owner).toEqual(["g1"]);
    expect(loc.refs.map((r) => r.effectId).sort()).toEqual(["e-in-deep", "hide-a"]);
    expect(loc.refs.find((r) => r.effectId === "e-in-deep")!.path).toEqual(["g1", "fxs", "deep"]);
    expect([...loc.ancestors].sort()).toEqual(["fxs", "g1"].sort()); // g1 and fxs lead to the reference in deep
    expect(locate(m, { t: "prop", id: "p1" }).owner).toEqual(["g1", "fxs"]);
    expect(locate(m, { t: "prop", id: "p3" })).toMatchObject({ owner: null, refs: [] });
  });

  it("the effects of a group run in tree order: its own, then each subgroup's", () => {
    let m = sample();
    m = updateEffects(m, "g1", [fx("a", "show", "p0")]);
    m = updateEffects(m, "fxs", [fx("b", "show", "p1")]);
    m = updateEffects(m, "deep", [fx("c", "hide", "n:D")]);
    expect(allEffects(m.groups[0]).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(effectsAt(m, 1).map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(allProps(m.groups[0])).toEqual(["p0", "p1", "p2"]);
  });
});

/** Test helper: sets the effects of one node. */
function updateEffects(m: Meta, id: string, effects: Effect[]): Meta {
  const set = (n: Container): Container => (n.id === id ? { ...n, effects } : n.children ? { ...n, children: n.children.map((c) => set(c) as never) } : n);
  return { ...m, groups: m.groups.map((g) => set(g) as never) };
}

describe("effect state with owned props", () => {
  it("an owned prop appears with its group; an unowned one is always shown; an unowned one with an appearing effect waits for it", () => {
    let m = sample();
    m = updateEffects(m, "g2", [fx("w", "pop", "p3")]); // p3 is unowned and has an effect in group 2
    expect([...effectState(m, 0).shown]).toEqual([]);
    expect([...effectState(m, 1).shown].sort()).toEqual(["p0", "p1", "p2"]);
    expect([...effectState(m, 2).shown].sort()).toEqual(["p0", "p1", "p2", "p3"]);
    const plain = { ...sample(), props: [...sample().props!, text("p9")] };
    expect(effectState(plain, 0).shown.has("p9")).toBe(true); // unowned, no effect: always visible
  });

  it("an effect later in the same group hides an owned prop that just appeared; the state depends only on the step", () => {
    let m = sample();
    m = updateEffects(m, "deep", [fx("h", "hide", "p1"), fx("hn", "hide", "n:D")]);
    expect(effectState(m, 1).shown.has("p1")).toBe(false);
    expect(effectState(m, 1).hidden.has("n:D")).toBe(true);
    const at = (n: number) => JSON.stringify([[...effectState(m, n).shown].sort(), [...effectState(m, n).hidden].sort()]);
    const forward = [0, 1, 2].map(at);
    expect([2, 0, 1].map(at)).toEqual([forward[2], forward[0], forward[1]]);
  });

  it("problems are found in subgroups and say which node holds the effect", () => {
    let m = sample();
    m = updateEffects(m, "deep", [fx("bad", "pop", "ghost")]);
    expect(effectProblems(m, new Set(["n:A"]))).toEqual([expect.objectContaining({ groupId: "g1", nodeId: "deep", effectId: "bad" })]);
  });
});

describe("timing", () => {
  it("a subgroup starts with its parent plus its delay, or after what came before it ends", () => {
    let m = sample();
    m = addSubgroup(m, "g1", { id: "later", name: "Later", kind: "effects" });
    m = updateEffects(m, "g1", [fx("a", "show", "p0", { duration: 1 })]);
    m = updateEffects(m, "fxs", [fx("b", "show", "p1", { delay: 0.5, duration: 2 })]);
    m = updateEffects(m, "later", [fx("c", "show", "p3", { duration: 1 })]);
    const at = (id: string, s: ReturnType<typeof scheduleEffects>) => s.find((x) => x.effect.id === id)!;
    let s = scheduleEffects(m.groups[0], 0.4);
    expect([at("a", s).start, at("b", s).start, at("c", s).start]).toEqual([0, 0.5, 0]); // all start together
    m = setNodeTiming(m, "later", { timing: "after", delay: 1 });
    s = scheduleEffects(m.groups[0], 0.4);
    expect(at("c", s).start).toBe(2.5 + 1); // fxs ends at 0.5 + 2; then the 1 s delay
    m = setNodeTiming(m, "fxs", { delay: 2 });
    s = scheduleEffects(m.groups[0], 0.4);
    expect(at("b", s).start).toBe(2.5); // the node's delay shifts what is under it
    expect(at("c", s).start).toBe(4.5 + 1);
  });

  it("an effect that starts after the group's fade waits for it, and its own delay is added", () => {
    const g: Container = { id: "g", effects: [fx("x", "show", "p", { timing: "after", delay: 0.5, duration: 1 })] };
    const s = scheduleEffects(g, 0.4);
    expect(s[0]).toMatchObject({ start: 0.9, end: 1.9, nodeId: "g" });
  });
});

describe("the file format", () => {
  it("round-trips a tree through the schema", () => {
    const m = sample();
    const back = parseMeta(JSON.stringify(m));
    expect(back.groups[0].children![0]).toMatchObject({ id: "fxs", kind: "effects", props: ["p1", "p2"] });
    expect(numbering(back).elements.get("n:D")).toBe("1.4.3.1");
  });

  it("rejects a tree that is too deep, that repeats an id, or that has too many nodes", () => {
    const base = { ...emptyMeta(), groups: [{ id: "g", name: "G", notes: "", elements: [] as string[] }] };
    const chain = (n: number) => { let c: any = { id: `n${n}`, name: "x", kind: "elements" }; for (let i = n - 1; i >= 1; i--) c = { id: `n${i}`, name: "x", kind: "elements", children: [c] }; return c; };
    expect(() => parseMeta(JSON.stringify({ ...base, groups: [{ ...base.groups[0], children: [chain(3)] }] }))).not.toThrow(); // group + 3 = four numbers
    expect(() => parseMeta(JSON.stringify({ ...base, groups: [{ ...base.groups[0], children: [chain(4)] }] }))).toThrow(/levels deep/);
    expect(() => parseMeta(JSON.stringify({ ...base, groups: [{ ...base.groups[0], children: [{ id: "g", name: "dup", kind: "elements" }] }] }))).toThrow(/used twice/);
    const many = Array.from({ length: MAX_NODES }, (_, i) => ({ id: `s${i}`, name: "x", kind: "elements" }));
    expect(() => parseMeta(JSON.stringify({ ...base, groups: [{ ...base.groups[0], children: many }] }))).toThrow(/at most/);
    expect(treeProblem(base.groups)).toBeNull();
  });

  it("a kind that is neither is refused", () => {
    const base = { ...emptyMeta(), groups: [{ id: "g", name: "G", notes: "", elements: [], children: [{ id: "s", name: "x", kind: "magic" }] }] };
    expect(() => parseMeta(JSON.stringify(base))).toThrow();
  });
});

describe("older files keep working unchanged (Phase 24 and 25 shapes)", () => {
  const demo = parseMeta(fs.readFileSync("samples/effects-demo.json", "utf8"));
  it("the effects demo, with its flat group effects and unowned props, behaves as before", () => {
    expect([...effectState(demo, 0).shown]).toEqual([]);
    expect([...effectState(demo, 1).shown]).toEqual(["note"]);
    expect([...effectState(demo, 2).shown].sort()).toEqual(["badge", "caption", "note"]);
    expect([...effectState(demo, 3).shown].sort()).toEqual(["caption", "note"]);
    expect([...effectState(demo, 3).hidden]).toEqual(["n:A"]);
    expect(effectsAt(demo, 2).map((e) => e.id)).toEqual(["e2", "e3"]);
    expect(numbering(demo).elements.get("n:B")).toBe("2.2");
  });
  it("every older sample presentation still parses and has no tree", () => {
    for (const f of fs.readdirSync("samples").filter((x) => x.endsWith(".json") && !["group-tree-demo.json", "drawing-demo.json"].includes(x))) {
      const m = parseMeta(fs.readFileSync(`samples/${f}`, "utf8"));
      expect(m.groups.every((g) => !g.children), f).toBe(true);
    }
  });
  it("removeItem on a presentation without a tree changes nothing but the item", () => {
    const m = removeItem(demo, { t: "element", key: "n:B" });
    expect(m.groups[1].elements).toEqual(["e:L_A_B_0"]);
    expect(m.groups[0]).toEqual(demo.groups[0]);
  });
});

describe("the group tree demo sample", () => {
  const demo = parseMeta(fs.readFileSync("samples/group-tree-demo.json", "utf8"));
  const n = numbering(demo);
  it("is numbered as its notes say", () => {
    expect([n.elements.get("n:A"), n.nodes.get("g1-caption"), n.props.get("caption")]).toEqual(["1.1", "1.2", "1.2.1"]);
    expect([n.elements.get("e:L_A_B_0"), n.nodes.get("g2-box"), n.elements.get("n:B"), n.nodes.get("g2-badge"), n.props.get("badge")]).toEqual(["2.1", "2.2", "2.2.1", "2.3", "2.3.1"]);
    expect(n.props.get("note")).toBeUndefined(); // owned by nothing
  });
  it("reveals subgroup elements with their group and brings owned props in with it", () => {
    expect([...visibleKeys(demo, 2)].sort()).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
    expect([...effectState(demo, 0).shown]).toEqual(["note"]); // the unowned note is always there
    expect([...effectState(demo, 1).shown].sort()).toEqual(["caption", "note"]);
    expect([...effectState(demo, 2).shown].sort()).toEqual(["badge", "caption", "note"]);
    expect([...effectState(demo, 3).shown].sort()).toEqual(["caption", "note"]);
    expect([...effectState(demo, 3).hidden]).toEqual(["n:A"]);
  });
  it("starts the badge a second after the box, and plays the caption after the group's fade", () => {
    const s = scheduleEffects(demo.groups[1], 0.4);
    expect(s.find((x) => x.effect.id === "p1")!.start).toBe(0 + 0 + 1); // the subgroup starts `after` the (empty) group effects, plus its 1 s delay
    expect(scheduleEffects(demo.groups[0], 0.4).find((x) => x.effect.id === "t1")!.start).toBe(0.4);
  });
  it("has no effect that points at nothing", () => {
    expect(effectProblems(demo, new Set(["n:A", "n:B", "n:C", "e:L_A_B_0", "e:L_B_C_0"]))).toEqual([]);
  });
});

describe("moving a prop takes its appearing effects with it", () => {
  const fx = (id: string, type: "draw" | "pop" | "hide", target = "d") => ({ id, type, target, timing: "with" as const, delay: 0, duration: 1 });
  const at = (m: any, id: string) => findNode(m, id)!.node;

  it("the pen drawing follows the drawing from its group to another", () => {
    const m: any = { props: [], groups: [{ id: "a", props: ["d"], effects: [fx("e1", "draw")] }, { id: "b" }] };
    const moved = moveItem(m, { t: "prop", id: "d" }, "b");
    expect(at(moved, "b").props).toEqual(["d"]);
    expect(at(moved, "b").effects?.map((e) => e.id)).toEqual(["e1"]);
    expect(at(moved, "a").effects).toBeUndefined();
    expect(at(moved, "a").props ?? []).toEqual([]);
  });

  it("it also follows a prop that belonged to no group, from wherever its effect was", () => {
    const m: any = { props: [], groups: [{ id: "a", effects: [fx("e1", "pop")] }, { id: "b" }, { id: "c" }] };
    const moved = moveItem(m, { t: "prop", id: "d" }, "c");
    expect(at(moved, "c").effects?.map((e) => e.id)).toEqual(["e1"]);
    expect(at(moved, "a").effects).toBeUndefined();
  });

  it("a later effect that hides it stays where it is, and so do effects on other props", () => {
    const m: any = { props: [], groups: [{ id: "a", props: ["d", "x"], effects: [fx("e1", "draw"), fx("e2", "pop", "x")] }, { id: "b" }, { id: "c", effects: [fx("e3", "hide")] }] };
    const moved = moveItem(m, { t: "prop", id: "d" }, "b");
    expect(at(moved, "b").effects?.map((e) => e.id)).toEqual(["e1"]);
    expect(at(moved, "a").effects?.map((e) => e.id)).toEqual(["e2"]);
    expect(at(moved, "c").effects?.map((e) => e.id)).toEqual(["e3"]);
  });

  it("moving it into a prop group inside the same group, or reordering within a node, keeps the effect where it can run", () => {
    const m: any = { props: [], groups: [{ id: "a", props: ["d"], effects: [fx("e1", "draw")], children: [{ id: "a1", name: "P", kind: "effects" }] }] };
    const into = moveItem(m, { t: "prop", id: "d" }, "a1");
    expect(at(into, "a1").effects?.map((e) => e.id)).toEqual(["e1"]);
    const same = moveItem(m, { t: "prop", id: "d" }, "a", 0);
    expect(at(same, "a").effects?.map((e) => e.id)).toEqual(["e1"]);
  });

  it("elements are not affected, and the result still plays at the new group's step", () => {
    const m: any = { props: [], groups: [{ id: "a", props: ["d"], effects: [fx("e1", "draw")] }, { id: "b" }] };
    expect(effectsAt(m, 1)).toHaveLength(1);
    const moved = moveItem(m, { t: "prop", id: "d" }, "b");
    expect(effectsAt(moved, 1)).toHaveLength(0);
    expect(effectsAt(moved, 2).map((e) => e.id)).toEqual(["e1"]);
  });
});
