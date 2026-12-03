import { describe, expect, it } from "vitest";
import { PropSchema, effectState, effectsAt, revealEffect, stylesFor, withReveals, type Prop, type Reveal } from "../src/model/effects";
import { MetaSchema, emptyMeta } from "../src/model/presentation";
import { moveItem } from "../src/model/tree";

const drawing = (id: string, reveal?: Reveal): Prop => ({ id, kind: "drawing", x: 0, y: 0, w: 10, h: 10, vw: 10, vh: 10, strokes: [{ color: "#111827", width: 2, points: [[0, 0], [5, 5]] }], alt: "", ...(reveal ? { reveal } : {}) });
const text = (id: string, reveal?: Reveal): Prop => ({ id, kind: "text", text: "Hi", x: 0, y: 0, fontSize: 20, color: "#111827", ...(reveal ? { reveal } : {}) });

describe("revealEffect", () => {
  it("maps each style to the effect it stands for, with defaults", () => {
    expect(revealEffect(drawing("d", { style: "pen" }))).toMatchObject({ id: "reveal-d", type: "draw", target: "d", timing: "with", delay: 0, duration: 1.5 });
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
    expect(stylesFor("drawing")).toEqual(["instant", "fade", "pop", "pen"]);
    expect(stylesFor("text")).toEqual(["instant", "fade", "pop", "type"]);
    expect(stylesFor("image")).toEqual(["instant", "fade", "pop"]);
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
