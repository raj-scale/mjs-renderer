import { MAX_FOOTNOTE, createGroup, emptyMeta, parseMeta, updateGroup } from "../src/model/presentation";
import { describe, expect, it } from "vitest";
import { cssMatrix, matrixBetween, morphWanted, planMorph, IDENTITY, MORPH_MAX_SCALE, type Measured } from "../src/model/morph";
import { MetaSchema, DEFAULT_MORPH_SECONDS } from "../src/model/presentation";

const m = (x: number, y: number, w: number, h: number, look = "a"): Measured => ({ box: { x, y, w, h }, look });

describe("planMorph", () => {
  it("matches by id: shared things move, the rest leave or enter", () => {
    const plan = planMorph(new Map([["a", m(0, 0, 10, 10)], ["b", m(50, 0, 10, 10)]]), new Map([["a", m(100, 20, 20, 10)], ["c", m(0, 0, 5, 5)]]));
    expect(plan.moves.map((x) => x.id)).toEqual(["a"]);
    expect(plan.leaving).toEqual(["b"]);
    expect(plan.entering).toEqual(["c"]);
  });
  it("marks a thing that stayed where it was, and one whose look changed", () => {
    const plan = planMorph(new Map([["same", m(5, 5, 10, 10)], ["recoloured", m(0, 0, 10, 10, "red")]]), new Map([["same", m(5.2, 5, 10, 10)], ["recoloured", m(40, 0, 10, 10, "grey")]]));
    expect(plan.moves.find((x) => x.id === "same")).toMatchObject({ still: true, changed: false });
    expect(plan.moves.find((x) => x.id === "recoloured")).toMatchObject({ still: false, changed: true });
  });
});

describe("matrixBetween", () => {
  it("is the identity for the same box", () => {
    expect(matrixBetween({ x: 10, y: 20, w: 30, h: 40 }, { x: 10, y: 20, w: 30, h: 40 })).toEqual({ ...IDENTITY, tx: 0, ty: 0 });
  });
  it("puts the new box's corners where the old box's were", () => {
    const from = { x: 100, y: 50, w: 40, h: 20 }, to = { x: 300, y: 200, w: 80, h: 60 };
    const mt = matrixBetween(from, to);
    const map = (px: number, py: number) => [mt.a * px + mt.tx, mt.d * py + mt.ty];
    expect(map(to.x, to.y)).toEqual([from.x, from.y]);
    expect(map(to.x + to.w, to.y + to.h)).toEqual([from.x + from.w, from.y + from.h]);
  });
  it("works in a scaled, offset space (an SVG's user units)", () => {
    const from = { x: 120, y: 80, w: 100, h: 50 }, to = { x: 420, y: 280, w: 100, h: 50 };
    const space = { k: 2, ox: 20, oy: 10 };
    const mt = matrixBetween(from, to, space);
    // a point of the new box in user units, carried by the matrix, lands on the old box's corner in user units
    const u = (px: number, ox: number) => (px - ox) / space.k;
    expect(mt.a * u(to.x, space.ox) + mt.tx).toBeCloseTo(u(from.x, space.ox));
    expect(mt.d * u(to.y, space.oy) + mt.ty).toBeCloseTo(u(from.y, space.oy));
  });
  it("keeps a sliver from exploding and a flat box from dividing by zero", () => {
    expect(matrixBetween({ x: 0, y: 0, w: 1000, h: 1000 }, { x: 0, y: 0, w: 2, h: 2 }).a).toBe(MORPH_MAX_SCALE);
    expect(matrixBetween({ x: 0, y: 0, w: 10, h: 0 }, { x: 0, y: 0, w: 0, h: 10 })).toMatchObject({ a: 1, d: 1 });
    expect(cssMatrix({ a: 1, d: 2, tx: 3, ty: 4 })).toBe("matrix(1, 0, 0, 2, 3, 4)");
  });
});

describe("morphWanted", () => {
  const base = { effect: "morph", switchedOff: false, sameSlide: false, instant: false, reducedMotion: false };
  it("needs the slide to ask, and nothing to stand in the way", () => {
    expect(morphWanted(base)).toBe(true);
    expect(morphWanted({ ...base, effect: undefined })).toBe(false);
    expect(morphWanted({ ...base, effect: "none" })).toBe(false);
    expect(morphWanted({ ...base, switchedOff: true })).toBe(false);
    expect(morphWanted({ ...base, sameSlide: true })).toBe(false);
    expect(morphWanted({ ...base, instant: true })).toBe(false);
    expect(morphWanted({ ...base, reducedMotion: true })).toBe(false);
  });
});

describe("Meta.transition", () => {
  const meta = { formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", groups: [], references: [] };
  it("is optional and checked", () => {
    expect(MetaSchema.parse(meta).transition).toBeUndefined();
    expect(MetaSchema.parse({ ...meta, transition: { effect: "morph", seconds: 1.2 } }).transition).toEqual({ effect: "morph", seconds: 1.2 });
    expect(() => MetaSchema.parse({ ...meta, transition: { effect: "spin" } })).toThrow();
    expect(() => MetaSchema.parse({ ...meta, transition: { effect: "morph", seconds: 0.01 } })).toThrow();
    expect(DEFAULT_MORPH_SECONDS).toBeGreaterThan(0);
  });
});

describe("footnote", () => {
  it("is stored on a step, keeps spaces while typing, is cut to the limit and removed when empty", () => {
    let m = createGroup(emptyMeta(), "A", []);
    const id = m.groups[0]!.id;
    m = updateGroup(m, id, { footnote: "Two words " });
    expect(m.groups[0]!.footnote).toBe("Two words ");
    m = updateGroup(m, id, { footnote: "x".repeat(MAX_FOOTNOTE + 50) });
    expect(m.groups[0]!.footnote!.length).toBe(MAX_FOOTNOTE);
    expect(parseMeta(JSON.stringify(m)).groups[0]!.footnote).toBeDefined();
    m = updateGroup(m, id, { footnote: "  " });
    expect("footnote" in m.groups[0]!).toBe(false);
  });
});
