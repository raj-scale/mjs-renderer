import { describe, expect, it } from "vitest";
import { autoEffectsAt, effectProblems, effectsAt, effectState, withoutHidden, type Effect, type Prop } from "../src/model/effects";
import { MetaSchema, emptyMeta } from "../src/model/presentation";

const fx = (id: string, type: Effect["type"], target: string, over: Partial<Effect> = {}): Effect => ({ id, type, target, timing: "with", delay: 0, duration: 0.8, ...over });
const text = (id: string): Prop => ({ id, kind: "text", text: "Hello", x: 10, y: 10, fontSize: 32, color: "#111827" });
const image = (id: string): Prop => ({ id, kind: "image", asset: "logo.png", alt: "", x: 0, y: 0, w: 100, h: 50 });

const meta = (groups: { id: string; effects?: Effect[] }[], props: Prop[] = []) => ({ groups, props });

describe("effectState", () => {
  it("a prop with no appearing effect is always shown; one with an effect appears at its step", () => {
    const m = meta([{ id: "a" }, { id: "b", effects: [fx("1", "type", "cap")] }], [text("cap"), text("logo")]);
    expect([...effectState(m, 0).shown]).toEqual(["logo"]);
    expect([...effectState(m, 1).shown]).toEqual(["logo"]);
    expect([...effectState(m, 2).shown].sort()).toEqual(["cap", "logo"]);
  });

  it("hide removes a prop again, and a later show brings it back", () => {
    const m = meta([{ id: "a", effects: [fx("1", "pop", "p")] }, { id: "b", effects: [fx("2", "hide", "p")] }, { id: "c", effects: [fx("3", "show", "p")] }], [image("p")]);
    expect([...effectState(m, 1).shown]).toEqual(["p"]);
    expect([...effectState(m, 2).shown]).toEqual([]);
    expect([...effectState(m, 3).shown]).toEqual(["p"]);
  });

  it("hides and restores diagram elements by key", () => {
    const m = meta([{ id: "a", effects: [fx("1", "hide", "n:A")] }, { id: "b", effects: [fx("2", "show", "n:A"), fx("3", "hide", "e:L_A_B_0")] }]);
    expect([...effectState(m, 1).hidden]).toEqual(["n:A"]);
    expect([...effectState(m, 2).hidden]).toEqual(["e:L_A_B_0"]);
  });

  it("depends only on the step, so going back or jumping gives the same state as arriving", () => {
    const m = meta([{ id: "a", effects: [fx("1", "pop", "p")] }, { id: "b", effects: [fx("2", "hide", "n:X")] }, { id: "c", effects: [fx("3", "hide", "p")] }], [image("p")]);
    const at = (n: number) => JSON.stringify([[...effectState(m, n).shown], [...effectState(m, n).hidden]]);
    const forward = [0, 1, 2, 3].map(at);
    expect([3, 1, 0, 2].map(at)).toEqual([forward[3], forward[1], forward[0], forward[2]]);
  });

  it("step values outside the range are clamped", () => {
    const m = meta([{ id: "a", effects: [fx("1", "pop", "p")] }], [image("p")]);
    expect([...effectState(m, -3).shown]).toEqual([]);
    expect([...effectState(m, 99).shown]).toEqual(["p"]);
  });

  it("effects of one group apply in list order", () => {
    const m = meta([{ id: "a", effects: [fx("1", "show", "p"), fx("2", "hide", "p")] }], [image("p")]);
    expect([...effectState(m, 1).shown]).toEqual([]);
  });
});

describe("effectsAt and withoutHidden", () => {
  it("effectsAt gives the effects of the group being arrived at, and none for step 0", () => {
    const e = fx("1", "pop", "p");
    const m = meta([{ id: "a", effects: [e] }]);
    expect(effectsAt(m, 1)).toEqual([e]);
    expect(effectsAt(m, 0)).toEqual([]);
    expect(effectsAt(m, 5)).toEqual([]);
  });
  it("withoutHidden takes hidden elements out of the visible set and leaves null alone", () => {
    expect([...withoutHidden(new Set(["a", "b"]), new Set(["b"]))!]).toEqual(["a"]);
    expect(withoutHidden(null, new Set(["b"]))).toBeNull();
    const same = new Set(["a"]);
    expect(withoutHidden(same, new Set())).toBe(same);
  });
});

describe("effectProblems", () => {
  const m = {
    props: [text("t"), image("i")],
    groups: [{ id: "g1", effects: [fx("1", "type", "i"), fx("2", "pop", "gone"), fx("3", "hide", "n:Z"), fx("4", "pop", "n:A"), fx("5", "hide", "n:A")] }],
  };
  it("reports each effect that points at nothing sensible, and only those", () => {
    const p = effectProblems(m, new Set(["n:A"]));
    expect(p.map((x) => x.effectId)).toEqual(["1", "2", "3", "4"]);
  });
});

describe("schema", () => {
  const base = { ...emptyMeta() };
  it("old files without props or effects still load", () => {
    expect(MetaSchema.parse(base).props).toBeUndefined();
  });
  it("fills defaults and accepts a text and an image prop with effects", () => {
    const m = MetaSchema.parse({
      ...base,
      props: [{ id: "cap", kind: "text", text: "Hi", x: 1, y: 2 }, { id: "logo", kind: "image", asset: "logo.png", x: 0, y: 0, w: 10, h: 10 }],
      groups: [{ id: "g", name: "G", notes: "", elements: [], effects: [{ id: "e", type: "type", target: "cap" }] }],
    });
    expect(m.props![0]).toMatchObject({ fontSize: 32, color: "#111827" });
    expect(m.groups[0].effects![0]).toMatchObject({ timing: "with", delay: 0, duration: 0.8 });
  });
  it("rejects an image that points outside its folder, an odd type, huge numbers and a bad effect", () => {
    const bad = (extra: object) => () => MetaSchema.parse({ ...base, ...extra });
    for (const asset of ["../x.png", "a/b.png", "x.svg", "x.exe", ".png"]) expect(bad({ props: [{ id: "i", kind: "image", asset, x: 0, y: 0, w: 1, h: 1 }] }), asset).toThrow();
    expect(bad({ props: [{ id: "t", kind: "text", text: "x", x: 1e9, y: 0 }] })).toThrow();
    expect(bad({ props: [{ id: "has space", kind: "text", text: "x", x: 0, y: 0 }] })).toThrow();
    expect(bad({ groups: [{ id: "g", name: "G", notes: "", elements: [], effects: [{ id: "e", type: "explode", target: "x" }] }] })).toThrow();
    expect(bad({ groups: [{ id: "g", name: "G", notes: "", elements: [], effects: [{ id: "e", type: "pop", target: "x", duration: 0 }] }] })).toThrow();
  });
});

describe("click-triggered effects", () => {
  const m = meta([{ id: "a" }, { id: "b", effects: [fx("1", "pop", "p", { trigger: "click" }), fx("2", "hide", "n:A", { trigger: "click" }), fx("3", "show", "q")] }], [image("p"), text("q")]);

  it("wait for the click on the current step, and happen once clicked", () => {
    expect([...effectState(m, 2, new Set()).shown]).toEqual(["q"]);
    expect([...effectState(m, 2, new Set()).hidden]).toEqual([]);
    expect([...effectState(m, 2, new Set(["1"])).shown].sort()).toEqual(["p", "q"]);
    expect([...effectState(m, 2, new Set(["2"])).hidden]).toEqual(["n:A"]);
  });

  it("have happened on any later step, and in the editor (no fired set)", () => {
    const later = meta([...m.groups, { id: "c" }], m.props);
    expect([...effectState(later, 3, new Set()).shown].sort()).toEqual(["p", "q"]);
    expect([...effectState(m, 2).shown].sort()).toEqual(["p", "q"]);
  });

  it("an owned prop that a pending click effect shows stays away until the click", () => {
    const o = { groups: [{ id: "a", props: ["p"], effects: [fx("1", "pop", "p", { trigger: "click" })] }], props: [image("p")] };
    expect([...effectState(o, 1, new Set()).shown]).toEqual([]);
    expect([...effectState(o, 1, new Set(["1"])).shown]).toEqual(["p"]);
  });

  it("only the automatic effects start on arrival, and the trigger is optional in a file", () => {
    expect(autoEffectsAt(m, 2).map((e) => e.id)).toEqual(["3"]);
    expect(effectsAt(m, 2)).toHaveLength(3);
    expect(MetaSchema.safeParse({ ...emptyMeta(), groups: [], props: [] }).success).toBe(true);
  });
});
