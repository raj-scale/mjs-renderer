import { describe, expect, it } from "vitest";
import { MAX_DRAWING_POINTS, MAX_STROKES, PropSchema, effectProblems, effectState, type Effect, type Prop } from "../src/model/effects";
import { makeDrawing, simplify, strokeLength } from "../src/model/drawingProp";
import { MetaSchema, emptyMeta } from "../src/model/presentation";
import { propBox } from "../src/diagram/extent";

const line = (n: number, y = 0) => Array.from({ length: n }, (_, i) => [i, y + Math.sin(i / 5)] as [number, number]);
const sketch = [{ color: "#e11d48", width: 4, points: line(60, 100) }];

describe("simplify", () => {
  it("keeps the ends and drops points on a straight line", () => {
    const pts = Array.from({ length: 50 }, (_, i) => [i, 2 * i] as [number, number]);
    expect(simplify(pts, 0.5)).toEqual([pts[0], pts[49]]);
  });
  it("keeps a corner", () => {
    const pts: [number, number][] = [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]];
    expect(simplify(pts, 0.5)).toEqual([[0, 0], [10, 0], [10, 10]]);
  });
  it("leaves one or two points alone", () => {
    expect(simplify([[1, 1]], 3)).toEqual([[1, 1]]);
    expect(simplify([[1, 1], [2, 2]], 3)).toHaveLength(2);
  });
});

describe("makeDrawing", () => {
  it("is null for no strokes", () => expect(makeDrawing("d", [])).toBeNull());
  it("moves the points into a padded box and fits the schema", () => {
    const d = makeDrawing("d", sketch)!;
    expect(d.x).toBeLessThan(0);
    expect(d.y).toBeLessThan(99);
    expect(d.strokes[0].points[0][0]).toBeGreaterThanOrEqual(0);
    expect(d.vw).toBe(d.w);
    expect(PropSchema.safeParse(d).success).toBe(true);
    expect(d.strokes[0].points.length).toBeLessThan(60);
  });
  it("a single dot makes a drawing", () => {
    const d = makeDrawing("d", [{ color: "#111827", width: 6, points: [[50, 50]] }])!;
    expect(d.strokes[0].points).toHaveLength(1);
    expect(d.w).toBeGreaterThan(1);
  });
  it("squeezes a drawing that is too big under the point limit", () => {
    const wiggly = Array.from({ length: 9000 }, (_, i) => [i, (i % 2) * 6] as [number, number]);
    const d = makeDrawing("d", [{ color: "#111827", width: 2, points: wiggly }])!;
    expect(d.strokes.reduce((n, s) => n + s.points.length, 0)).toBeLessThanOrEqual(MAX_DRAWING_POINTS);
    expect(PropSchema.safeParse(d).success).toBe(true);
  });
  it("keeps at most MAX_STROKES strokes", () => {
    const many = Array.from({ length: MAX_STROKES + 20 }, (_, i) => ({ color: "#111827", width: 2, points: [[i, 0], [i, 5]] as [number, number][] }));
    expect(makeDrawing("d", many)!.strokes).toHaveLength(MAX_STROKES);
  });
  it("measures a stroke for the time share", () => {
    expect(strokeLength({ color: "#000000", width: 1, points: [[0, 0], [3, 4]] })).toBe(5);
  });
  it("has a box like an image, for the canvas size", () => {
    const d = makeDrawing("d", sketch)!;
    expect(propBox(d)).toEqual({ left: d.x, top: d.y, right: d.x + d.w, bottom: d.y + d.h });
  });
});

describe("schema", () => {
  const ok = makeDrawing("d", sketch)!;
  it("refuses bad colours, widths, empty strokes and too many points", () => {
    expect(PropSchema.safeParse({ ...ok, strokes: [{ ...ok.strokes[0], color: "red" }] }).success).toBe(false);
    expect(PropSchema.safeParse({ ...ok, strokes: [{ ...ok.strokes[0], width: 500 }] }).success).toBe(false);
    expect(PropSchema.safeParse({ ...ok, strokes: [] }).success).toBe(false);
    expect(PropSchema.safeParse({ ...ok, strokes: [{ ...ok.strokes[0], points: [] }] }).success).toBe(false);
    const big = { ...ok.strokes[0], points: line(3000) };
    expect(PropSchema.safeParse({ ...ok, strokes: [big, big] }).success).toBe(false);
  });
  it("a presentation with a drawing and a pen effect round-trips, and older files still parse", () => {
    const fx: Effect = { id: "e1", type: "draw", target: "d", timing: "with", delay: 0, duration: 1.5, showPen: false };
    const meta = { ...emptyMeta(), props: [ok], groups: [{ id: "g1", name: "", notes: "", elements: ["n:A"], effects: [fx] }] };
    const parsed = MetaSchema.parse(JSON.parse(JSON.stringify(meta)));
    expect(parsed.props?.[0].kind).toBe("drawing");
    expect(parsed.groups[0].effects?.[0].showPen).toBe(false);
    expect(MetaSchema.safeParse(emptyMeta()).success).toBe(true);
  });
});

describe("the draw effect", () => {
  const d = makeDrawing("d", sketch)!;
  const fx = (over: Partial<Effect> = {}): Effect => ({ id: "e1", type: "draw", target: "d", timing: "with", delay: 0, duration: 1, ...over });
  const meta = (effects: Effect[], props: Prop[] = [d]) => ({ groups: [{ id: "a" }, { id: "b", effects }], props });

  it("makes the drawing appear at its step, and it stays after", () => {
    const m = meta([fx()]);
    expect([...effectState(m, 1).shown]).toEqual([]);
    expect([...effectState(m, 2).shown]).toEqual(["d"]);
  });
  it("waits for a click like any appearing effect", () => {
    const m = meta([fx({ trigger: "click" })]);
    expect([...effectState(m, 2, new Set()).shown]).toEqual([]);
    expect([...effectState(m, 2, new Set(["e1"])).shown]).toEqual(["d"]);
  });
  it("can be hidden again", () => {
    const m = { groups: [{ id: "a", effects: [fx()] }, { id: "b", effects: [fx({ id: "e2", type: "hide" })] }], props: [d] };
    expect([...effectState(m, 2).shown]).toEqual([]);
  });
  it("warns for the wrong kind of target, and not for a drawing", () => {
    const text: Prop = { id: "t", kind: "text", text: "Hi", x: 0, y: 0, fontSize: 20, color: "#111827" };
    expect(effectProblems(meta([fx()]), new Set())).toEqual([]);
    expect(effectProblems(meta([fx({ target: "t" })], [text]), new Set())[0].message).toMatch(/drawing/);
    expect(effectProblems(meta([fx({ target: "n:A" })]), new Set(["n:A"]))[0].message).toMatch(/not on a diagram element/);
    expect(effectProblems(meta([fx({ type: "type" })]), new Set())[0].message).toMatch(/text/i);
  });
});
