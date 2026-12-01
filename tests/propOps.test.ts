import { describe, expect, it } from "vitest";
import { addEffect, addProp, createGroup, emptyMeta, moveEffect, removeEffect, removeProp, updateEffect, updateProp, type Meta } from "../src/model/presentation";
import { effectState, type Effect, type Prop } from "../src/model/effects";
import { snapFrame } from "../src/model/snap";

const text = (id: string): Prop => ({ id, kind: "text", text: "Hi", x: 0, y: 0, fontSize: 32, color: "#111827" });
const fx = (id: string, target: string): Effect => ({ id, type: "show", target, timing: "with", delay: 0, duration: 0.8 });
const base = (): Meta => createGroup(createGroup(emptyMeta(), "One", ["n:A"], "g1"), "Two", ["n:B"], "g2");

describe("prop and effect operations", () => {
  it("adds a prop once and refuses a duplicate id", () => {
    const m = addProp(addProp(base(), text("a")), text("a"));
    expect(m.props).toHaveLength(1);
  });

  it("updates fields but never the id or the kind", () => {
    const m = updateProp(addProp(base(), text("a")), "a", { text: "Bye", id: "x", kind: "image", x: 5 });
    expect(m.props![0]).toMatchObject({ id: "a", kind: "text", text: "Bye", x: 5 });
  });

  it("removing a prop removes the effects that targeted it, and leaves no empty lists in the file", () => {
    let m = addProp(base(), text("a"));
    m = addEffect(m, "g1", fx("e1", "a"));
    m = addEffect(m, "g2", fx("e2", "a"));
    m = addEffect(m, "g2", fx("e3", "n:B"));
    const r = removeProp(m, "a");
    expect(r.props).toBeUndefined();
    expect(r.groups[0].effects).toBeUndefined();
    expect(r.groups[1].effects!.map((e) => e.id)).toEqual(["e3"]);
  });

  it("adds, edits, removes and reorders effects of one group only", () => {
    let m = addProp(base(), text("a"));
    m = addEffect(addEffect(addEffect(m, "g1", fx("e1", "a")), "g1", fx("e2", "a")), "g1", fx("e3", "a"));
    m = updateEffect(m, "g1", "e2", { delay: 2, type: "hide" });
    expect(m.groups[0].effects![1]).toMatchObject({ id: "e2", delay: 2, type: "hide" });
    m = moveEffect(m, "g1", 2, 0);
    expect(m.groups[0].effects!.map((e) => e.id)).toEqual(["e3", "e1", "e2"]);
    expect(moveEffect(m, "g1", 0, 9)).toBe(m); // out of range changes nothing
    m = removeEffect(m, "g1", "e1");
    expect(m.groups[0].effects!.map((e) => e.id)).toEqual(["e3", "e2"]);
    expect(m.groups[1].effects).toBeUndefined();
  });

  it("the order of effects in a group decides the end state", () => {
    let m = addProp(base(), text("a"));
    m = addEffect(addEffect(m, "g1", { ...fx("e1", "a"), type: "show" }), "g1", { ...fx("e2", "a"), type: "hide" });
    expect([...effectState(m, 1).shown]).toEqual([]);
    m = moveEffect(m, "g1", 1, 0);
    expect([...effectState(m, 1).shown]).toEqual(["a"]);
  });
});

describe("snapFrame", () => {
  const bounds = { left: 0, top: 0, right: 200, bottom: 100 };
  it("snaps edges and centre lines within the limit, each direction on its own", () => {
    const s = snapFrame({ x: 3, y: 40, w: 50, h: 20 }, bounds, 6);
    expect(s).toMatchObject({ x: 0, y: 40, guideX: 0 });
    expect(s.guideY).toBeDefined(); // y 40..60: its middle is 50, the diagram's middle
    expect(s.y).toBe(40);
    const t = snapFrame({ x: 80, y: 5, w: 40, h: 10 }, bounds, 6); // middle x = 100 = the diagram's middle; top 5 snaps to 0
    expect(t).toMatchObject({ x: 80, y: 0, guideX: 100, guideY: 0 });
  });
  it("does nothing outside the limit and snaps the right edge", () => {
    expect(snapFrame({ x: 20, y: 20, w: 30, h: 10 }, bounds, 6)).toEqual({ x: 20, y: 20, guideX: undefined, guideY: undefined });
    expect(snapFrame({ x: 168, y: 20, w: 30, h: 10 }, bounds, 6).x).toBe(170);
  });
});
