import { describe, expect, it } from "vitest";
import { MetaSchema, emptySvgMeta } from "../src/model/presentation";
import { effectProblems, effectState, revealEffect, withReveals, type Effect } from "../src/model/effects";

const fx = (e: Partial<Effect> & Pick<Effect, "id" | "type" | "target">): Effect => ({ timing: "with", delay: 0, duration: 0.8, ...e }) as Effect;
const meta = (groups: { id: string; effects: Effect[] }[]) => MetaSchema.parse({
  ...emptySvgMeta(), formatVersion: 1,
  props: [{ id: "bar", kind: "shape", x: 0, y: 0, w: 100, h: 20 }, { id: "t", kind: "text", text: "Old", x: 0, y: 50 }, { id: "d", kind: "drawing", x: 0, y: 0, w: 10, h: 10, vw: 10, vh: 10, strokes: [{ points: [[0, 0], [5, 5]], color: "#000000", width: 2 }] }],
  groups: groups.map((g) => ({ id: g.id, name: g.id, notes: "", elements: [], props: [], effects: g.effects })),
});

describe("the Group 1 effects fold into the state of a step", () => {
  const m = meta([
    { id: "1", effects: [fx({ id: "r", type: "rotate", target: "bar", to: 45, px: 0, py: 1 }), fx({ id: "f", type: "fill", target: "bar", to: 0.4 }), fx({ id: "b", type: "blur", target: "t" }), fx({ id: "s", type: "spotlight", target: "bar" })] },
    { id: "2", effects: [fx({ id: "f2", type: "fill", target: "bar", to: 1 }), fx({ id: "b2", type: "blur", target: "t", to: 0 }), fx({ id: "k", type: "strike", target: "t", color: "#112233" }), fx({ id: "s2", type: "spotlight", target: "bar", to: 0 })] },
    { id: "3", effects: [fx({ id: "k2", type: "strike", target: "t", to: 0 })] },
  ]);
  it("starts a filled prop empty, before any step", () => {
    expect(effectState(m, 0).mods.get("bar")?.fill).toEqual({ value: 0, dir: "left" });
  });
  it("applies rotate, fill, blur and the spotlight at step 1", () => {
    const s = effectState(m, 1);
    expect(s.mods.get("bar")).toMatchObject({ rotate: { deg: 45, px: 0, py: 1 }, fill: { value: 0.4 } });
    expect(s.mods.get("t")?.blur).toBe(12);
    expect(s.spotlight).toEqual({ target: "bar", strength: 0.7 });
  });
  it("undoes them by going back and by their own off values", () => {
    expect(effectState(m, 2).mods.get("bar")?.fill?.value).toBe(1);
    expect(effectState(m, 2).mods.get("t")).toMatchObject({ blur: 0, strike: "#112233" });
    expect(effectState(m, 2).spotlight).toBeNull();
    expect(effectState(m, 3).mods.get("t")?.strike).toBeUndefined();
    expect(effectState(m, 1).mods.get("t")?.strike).toBeUndefined();
  });
  it("makes a slide appear like a pop, and a reveal style stands for it", () => {
    const withSlide = MetaSchema.parse({ ...meta([{ id: "1", effects: [] }]), props: [{ id: "c", kind: "shape", x: 0, y: 0, w: 10, h: 10, reveal: { style: "slide", dir: "right" } }], groups: [{ id: "1", name: "1", notes: "", elements: [], props: ["c"] }] });
    expect(revealEffect(withSlide.props![0])).toMatchObject({ type: "slide", dir: "right" });
    expect(effectState(withReveals(withSlide), 0).shown.has("c")).toBe(false);
    expect(effectState(withReveals(withSlide), 1).shown.has("c")).toBe(true);
  });
  it("names what is wrong with a misplaced effect", () => {
    const bad = meta([{ id: "1", effects: [fx({ id: "a", type: "rotate", target: "bar" }), fx({ id: "b", type: "fill", target: "bar", to: 2 }), fx({ id: "c", type: "strike", target: "d" })] }]);
    expect(effectProblems(bad, new Set()).map((p) => p.message)).toEqual(["Rotating needs an angle (to).", "Filling needs a fraction from 0 to 1 (to).", "Striking works on a text, a shape or an image."]);
  });
});

describe("the Group 2 marks", () => {
  const m = meta([
    { id: "1", effects: [fx({ id: "e", type: "encircle", target: "bar" }), fx({ id: "s", type: "stamp", target: "bar", form: "cross" }), fx({ id: "k", type: "mark", target: "t", form: "underline", color: "#112233" })] },
    { id: "2", effects: [fx({ id: "e2", type: "encircle", target: "bar", form: "box", color: "#445566" }), fx({ id: "s2", type: "stamp", target: "bar", to: 0 })] },
  ]);
  it("draws each mark with its default form and colour, and a given one", () => {
    const a = effectState(m, 1).mods;
    expect(a.get("bar")?.encircle).toEqual({ form: "ring", color: "#FFB547" });
    expect(a.get("bar")?.stamp).toEqual({ form: "cross", color: "#E5484D" });
    expect(a.get("t")?.mark).toEqual({ form: "underline", color: "#112233" });
  });
  it("replaces and removes them, and going back restores them", () => {
    const b = effectState(m, 2).mods.get("bar")!;
    expect(b.encircle).toEqual({ form: "box", color: "#445566" });
    expect(b.stamp).toBeUndefined();
    expect(effectState(m, 1).mods.get("bar")?.stamp).toBeDefined();
  });
  it("refuses a form that belongs to another effect, and a marker on anything but text", () => {
    const bad = meta([{ id: "1", effects: [fx({ id: "a", type: "stamp", target: "bar", form: "ring" }), fx({ id: "b", type: "mark", target: "bar" })] }]);
    expect(effectProblems(bad, new Set()).map((p) => p.message)).toEqual(["stamp takes the form check or cross, not ring.", "A marker or underline works on a text prop."]);
  });
});

import { pathOffsets } from "../src/model/effects";

describe("move along a path", () => {
  it("starts at the start, ends exactly at the end and bends through the points", () => {
    const pts = pathOffsets({ dx: 200, dy: 0, via: [[100, -80]] }, 20);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[20]).toEqual([200, 0]);
    expect(pts[10][0]).toBeCloseTo(100, 5);
    expect(pts[10][1]).toBeCloseTo(-80, 5);
    expect(Math.min(...pts.map((p) => p[1]))).toBeLessThan(-70);
  });
  it("is a straight line with no points", () => {
    const pts = pathOffsets({ dx: 100, dy: 50 }, 4);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[4]).toEqual([100, 50]);
    for (const p of pts) expect(p[1]).toBeCloseTo(p[0] / 2, 5); // on the straight line, whatever the spacing
  });
  it("only belongs on a move", () => {
    const bad = meta([{ id: "1", effects: [fx({ id: "a", type: "dim", target: "bar", via: [[1, 1]] })] }]);
    expect(effectProblems(bad, new Set()).map((p) => p.message)).toEqual(["Points to pass through (via) only work on a move."]);
  });
});
