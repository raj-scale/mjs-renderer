import { describe, expect, it } from "vitest";
import { DEFAULT_PEN_SPEED, PEN_LEVELS, PropSchema, drawingLength, effectState, effectsAt, penLevelOf, penSpeedOf, penTime, revealEffect, stylesFor, withReveals, type DrawingProp, type Prop, type Reveal } from "../src/model/effects";
import { MetaSchema, emptyMeta } from "../src/model/presentation";
import { moveItem } from "../src/model/tree";

const drawing = (id: string, reveal?: Reveal): Prop => ({ id, kind: "drawing", x: 0, y: 0, w: 10, h: 10, vw: 10, vh: 10, strokes: [{ color: "#111827", width: 2, points: [[0, 0], [5, 5]] }], alt: "", ...(reveal ? { reveal } : {}) });
const text = (id: string, reveal?: Reveal): Prop => ({ id, kind: "text", text: "Hi", x: 0, y: 0, fontSize: 20, color: "#111827", ...(reveal ? { reveal } : {}) });

describe("revealEffect", () => {
  it("maps each style to the effect it stands for, with defaults", () => {
    expect(revealEffect(drawing("d", { style: "pen" }))).toMatchObject({ id: "reveal-d", type: "draw", target: "d", timing: "with", delay: 0, duration: 0.2 }); // a very short line at the default speed
    expect(revealEffect(drawing("d", { style: "pop" }))?.type).toBe("pop");
    expect(revealEffect(drawing("d", { style: "fade" }))?.type).toBe("show");
    expect(revealEffect(text("t", { style: "type" }))).toMatchObject({ type: "type", duration: 1.2 });
  });
  it("carries the settings across, and writes only what is not the default", () => {
    const e = revealEffect(drawing("d", { style: "pen", timing: "after", delay: 0.5, duration: 3, trigger: "click", showPen: false }))!;
    expect(e).toMatchObject({ timing: "after", delay: 0.5, duration: 3, trigger: "click", showPen: false });
    expect(Object.keys(revealEffect(drawing("d", { style: "pen" }))!)).not.toContain("trigger");
    expect(Object.keys(revealEffect(drawing("d", { style: "pen" }))!)).not.toContain("showPen");
  });
  it("is nothing for instant, for no reveal, and for a style the kind does not have", () => {
    expect(revealEffect(drawing("d"))).toBeNull();
    expect(revealEffect(drawing("d", { style: "instant" }))).toBeNull();
    expect(revealEffect(text("t", { style: "pen" }))).toBeNull();
    expect(revealEffect(drawing("d", { style: "type" }))).toBeNull();
  });
  it("lists the styles each kind offers", () => {
    expect(stylesFor("drawing")).toEqual(["instant", "fade", "pop", "slide", "pen"]);
    expect(stylesFor("text")).toEqual(["instant", "fade", "pop", "slide", "type"]);
    expect(stylesFor("image")).toEqual(["instant", "fade", "pop", "slide"]);
  });
});

describe("withReveals", () => {
  it("puts the effect first on the node that owns the prop, in subgroups too, and returns the same object when there is none", () => {
    const own = { effects: [{ id: "x", type: "hide" as const, target: "z", timing: "with" as const, delay: 0, duration: 1 }] };
    const m = { props: [drawing("d", { style: "pen" }), text("t")], groups: [{ id: "a", props: ["t"], ...own }, { id: "b", children: [{ id: "b1", props: ["d"] }] }] };
    const r = withReveals(m) as any;
    expect(r.groups[1].children[0].effects.map((e: any) => e.id)).toEqual(["reveal-d"]);
    expect(r.groups[0]).toBe(m.groups[0]); // untouched nodes are the same objects
    expect(withReveals({ props: [text("t")], groups: [{ id: "a", props: ["t"] }] })).toEqual({ props: [text("t")], groups: [{ id: "a", props: ["t"] }] });
    const plain = { props: [drawing("d")], groups: [{ id: "a", props: ["d"] }] };
    expect(withReveals(plain)).toBe(plain);
  });
  it("goes before the node's own effects", () => {
    const m = { props: [drawing("d", { style: "pop" })], groups: [{ id: "a", props: ["d"], effects: [{ id: "x", type: "hide" as const, target: "n:A", timing: "with" as const, delay: 0, duration: 1 }] }] };
    expect((withReveals(m).groups[0] as any).effects.map((e: any) => e.id)).toEqual(["reveal-d", "x"]);
  });
  it("a pen reveal makes the prop appear with its group, plays on arrival, and waits for a click when asked", () => {
    const m = withReveals({ props: [drawing("d", { style: "pen" })], groups: [{ id: "a" }, { id: "b", props: ["d"] }] });
    expect([...effectState(m, 1).shown]).toEqual([]);
    expect([...effectState(m, 2).shown]).toEqual(["d"]);
    expect(effectsAt(m, 2).map((e) => e.type)).toEqual(["draw"]);
    const click = withReveals({ props: [drawing("d", { style: "pen", trigger: "click" })], groups: [{ id: "b", props: ["d"] }] });
    expect([...effectState(click, 1, new Set()).shown]).toEqual([]);
    expect([...effectState(click, 1, new Set(["reveal-d"])).shown]).toEqual(["d"]);
  });
  it("a prop that belongs to no group is simply on screen", () => {
    const m = withReveals({ props: [drawing("d", { style: "pen" })], groups: [{ id: "a" }] });
    expect(effectsAt(m, 1)).toEqual([]);
    expect([...effectState(m, 0).shown]).toEqual(["d"]);
  });
  it("moving the prop moves its reveal, because it belongs to the prop", () => {
    const m: any = { props: [drawing("d", { style: "pen" })], groups: [{ id: "a", props: ["d"] }, { id: "b" }] };
    const moved = moveItem(m, { t: "prop", id: "d" }, "b");
    expect(effectsAt(withReveals(moved), 1)).toEqual([]);
    expect(effectsAt(withReveals(moved), 2).map((e) => e.id)).toEqual(["reveal-d"]);
  });
});

describe("the file", () => {
  it("accepts a reveal on every kind, refuses an unknown style or a bad number, and older files parse unchanged", () => {
    expect(PropSchema.safeParse(drawing("d", { style: "pen", delay: 1 })).success).toBe(true);
    expect(PropSchema.safeParse(text("t", { style: "type" })).success).toBe(true);
    expect(PropSchema.safeParse({ ...text("t"), reveal: { style: "spin" } }).success).toBe(false);
    expect(PropSchema.safeParse({ ...text("t"), reveal: { style: "pop", duration: 0 } }).success).toBe(false);
    expect(PropSchema.safeParse({ ...text("t"), reveal: { style: "pop", delay: 999 } }).success).toBe(false);
    expect(MetaSchema.safeParse(emptyMeta()).success).toBe(true);
    const round = MetaSchema.parse(JSON.parse(JSON.stringify({ ...emptyMeta(), props: [drawing("d", { style: "pen", showPen: false })] })));
    expect((round.props?.[0] as any).reveal).toEqual({ style: "pen", showPen: false });
  });
});

describe("the pen's speed", () => {
  const long = (reveal: Reveal, w = 400): DrawingProp => ({ ...(drawing("d", reveal) as DrawingProp), w, h: 100, vw: 400, vh: 100, strokes: [{ color: "#111827", width: 2, points: [[0, 0], [400, 0]] }, { color: "#111827", width: 2, points: [[0, 50], [200, 50]] }] });
  it("measures the line in diagram units, through the box it is shown in", () => {
    expect(drawingLength(long({ style: "pen" }))).toBeCloseTo(600 * Math.sqrt(1), 5);
    expect(drawingLength(long({ style: "pen" }, 800))).toBeCloseTo(600 * Math.sqrt(2), 5); // shown twice as wide: longer
  });
  it("the time is the length over the speed, so a faster pen takes less time and a longer line more", () => {
    const d = long({ style: "pen", speed: 100 });
    expect(revealEffect(d)!.duration).toBe(6);
    expect(revealEffect({ ...d, reveal: { style: "pen", speed: 300 } })!.duration).toBe(2);
    expect(revealEffect({ ...d, strokes: [d.strokes[0]], reveal: { style: "pen", speed: 100 } })!.duration).toBe(4); // one stroke less
  });
  it("speed wins over a duration, a duration still works without a speed, and the default is the default speed", () => {
    const d = long({ style: "pen", speed: 100, duration: 9 });
    expect(revealEffect(d)!.duration).toBe(6);
    expect(revealEffect({ ...d, reveal: { style: "pen", duration: 9 } })!.duration).toBe(9);
    expect(revealEffect({ ...d, reveal: { style: "pen" } })!.duration).toBe(penTime(d, DEFAULT_PEN_SPEED));
  });
  it("the slider levels run from slow to fast, the default is level 5, and a speed maps back to its level", () => {
    const speeds = Array.from({ length: PEN_LEVELS }, (_, i) => penSpeedOf(i + 1));
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    expect(new Set(speeds).size).toBe(PEN_LEVELS);
    expect(penLevelOf(DEFAULT_PEN_SPEED)).toBe(5);
    for (let l = 1; l <= PEN_LEVELS; l++) expect(penLevelOf(penSpeedOf(l))).toBe(l);
    expect(penLevelOf(1)).toBe(1);
    expect(penLevelOf(1e6)).toBe(PEN_LEVELS);
  });
  it("the file accepts a speed within range and refuses one outside it", () => {
    expect(PropSchema.safeParse(drawing("d", { style: "pen", speed: 150 })).success).toBe(true);
    expect(PropSchema.safeParse(drawing("d", { style: "pen", speed: 1 })).success).toBe(false);
    expect(PropSchema.safeParse(drawing("d", { style: "pen", speed: 1e6 })).success).toBe(false);
  });
});
