import { describe, expect, it } from "vitest";
import { parseScene } from "../src/model/scene";

const base = {
  layers: [
    { id: "title", kind: "text", text: "Hello", x: 0, y: 0 },
    { id: "logo", kind: "image", asset: "logo.png", x: 10, y: 10, w: 100, h: 100 },
    { id: "bar", kind: "shape", x: 0, y: 200, w: 50, h: 20 },
  ],
  beats: [{ name: "Intro", moves: [{ do: "enter", layer: "title", how: "type" }, { do: "enter", layer: "logo" }] }],
};

describe("scene spec", () => {
  it("accepts a valid scene and fills defaults", () => {
    const r = parseScene(base);
    expect(r.errors).toBeUndefined();
    expect(r.spec!.layers[0]).toMatchObject({ fontSize: 32, color: "#ffffff" });
  });
  it("reports unknown layers, repeats and wrong kinds in plain words", () => {
    const r = parseScene({
      layers: [...base.layers, { id: "bar", kind: "shape", x: 0, y: 0, w: 1, h: 1 }],
      beats: [{ name: "B", moves: [
        { do: "enter", layer: "ghost" }, { do: "enter", layer: "logo", how: "type" },
        { do: "enter", layer: "logo" }, { do: "count", layer: "bar", from: 0, to: 9 },
      ] }],
    });
    const text = r.errors!.join("\n");
    expect(text).toContain('used twice');
    expect(text).toContain('"ghost", which does not exist');
    expect(text).toContain('"type" only works on text layers');
    expect(text).toContain('entered more than once');
    expect(text).toContain('count needs a text layer');
  });
  it("rejects bad shapes (colour, folder in asset, empty beat)", () => {
    expect(parseScene({ ...base, beats: [{ name: "x", moves: [] }] }).errors).toBeDefined();
    expect(parseScene({ ...base, layers: [{ id: "a", kind: "image", asset: "../x.txt", x: 0, y: 0, w: 1, h: 1 }] }).errors).toBeDefined();
    expect(parseScene({ ...base, background: "red" }).errors).toBeDefined();
  });
});

import { compileScene } from "../src/model/scene";
import { MetaSchema, emptySvgMeta } from "../src/model/presentation";

describe("scene compiler", () => {
  it("builds props, one group per beat and valid meta", () => {
    const r = compileScene({
      title: "Demo", layers: base.layers,
      beats: [
        { name: "Intro", narration: "Hi", stagger: 0.3, moves: [{ do: "enter", layer: "title", how: "type" }, { do: "enter", layer: "logo", how: "pop" }] },
        { name: "Grow", moves: [{ do: "move", layer: "logo", dx: 100 }, { do: "highlight", layer: "bar" }, { do: "text", layer: "title", text: "Bye" }] },
      ],
    });
    expect(r.errors).toBeUndefined();
    const s = r.scene!;
    expect(s.groups.map((g) => g.props)).toEqual([["title", "logo"], []]);
    expect(s.props.find((p) => p.id === "logo")).toMatchObject({ reveal: { style: "pop", delay: 0.3 } });
    expect(s.groups[1].effects!.map((e) => e.type)).toEqual(["move", "pulse", "settext"]);
    expect(s.assets).toEqual(["logo.png"]);
    expect(() => MetaSchema.parse({ ...emptySvgMeta(), groups: s.groups, props: s.props })).not.toThrow();
  });
  it("compiles scale, count and camera into effects", () => {
    const r = compileScene({
      layers: [...base.layers, { id: "n", kind: "text", text: "0", x: 0, y: 0 }],
      beats: [{ name: "B", moves: [{ do: "scale", layer: "logo", to: 2, ease: "spring" }, { do: "count", layer: "n", from: 0, to: 1500, text: "${n}K", ease: "linear" }, { do: "camera", layer: "logo", zoom: 2.5 }, { do: "camera", layer: "logo" }] }],
    });
    expect(r.errors).toBeUndefined();
    const fx = r.scene!.groups[0].effects!;
    expect(fx.map((e) => e.type)).toEqual(["scale", "count", "camera", "camera"]);
    expect(fx[0]).toMatchObject({ scale: 2, ease: "spring" });
    expect(fx[1]).toMatchObject({ from: 0, to: 1500, text: "${n}K", ease: "linear" });
    expect(fx.slice(2).map((e) => e.scale)).toEqual([2.5, 1]);
  });
  it("compiles rotate, fill, strike, blur and spotlight, and a slide-in", () => {
    const r = compileScene({
      layers: [{ id: "bar", kind: "shape", x: 0, y: 0, w: 100, h: 20 }, { id: "t", kind: "text", text: "x", x: 0, y: 50 }],
      beats: [{ name: "B", moves: [{ do: "enter", layer: "bar", how: "slide", dir: "right" }, { do: "rotate", layer: "bar", to: 45, px: 0, py: 1 }, { do: "fill", layer: "bar", to: 0.6, start: 0.1, from: "bottom" }, { do: "strike", layer: "t", color: "#112233" }, { do: "blur", layer: "t" }, { do: "spotlight", layer: "bar", strength: 0.5 }] }, { name: "C", moves: [{ do: "strike", layer: "t", off: true }, { do: "blur", layer: "t", amount: 0 }, { do: "spotlight", layer: "bar", strength: 0 }] }],
    });
    expect(r.errors).toBeUndefined();
    expect(r.scene!.props.find((p) => p.id === "bar")!.reveal).toMatchObject({ style: "slide", dir: "right" });
    const fx = r.scene!.groups[0].effects!;
    expect(fx.map((e) => e.type)).toEqual(["rotate", "fill", "strike", "blur", "spotlight"]);
    expect(fx[0]).toMatchObject({ to: 45, px: 0, py: 1 });
    expect(fx[1]).toMatchObject({ to: 0.6, from: 0.1, dir: "bottom" });
    expect(fx[3]).toMatchObject({ to: 12 });
    expect(r.scene!.groups[1].effects!.map((e) => e.to)).toEqual([0, 0, 0]);
  });
  it("compiles encircle, stamp and mark, and refuses a mark on a shape", () => {
    const ok = compileScene({ layers: [{ id: "bar", kind: "shape", x: 0, y: 0, w: 100, h: 20 }, { id: "t", kind: "text", text: "x", x: 0, y: 50 }], beats: [{ name: "B", moves: [{ do: "encircle", layer: "bar", form: "box" }, { do: "stamp", layer: "bar" }, { do: "mark", layer: "t", form: "underline", color: "#112233" }] }, { name: "C", moves: [{ do: "stamp", layer: "bar", off: true }] }] });
    expect(ok.errors).toBeUndefined();
    expect(ok.scene!.groups[0].effects!.map((e) => [e.type, e.form, e.to])).toEqual([["encircle", "box", 1], ["stamp", undefined, 1], ["mark", "underline", 1]]);
    expect(ok.scene!.groups[1].effects![0]).toMatchObject({ type: "stamp", to: 0 });
    const bad = compileScene({ layers: [{ id: "bar", kind: "shape", x: 0, y: 0, w: 100, h: 20 }], beats: [{ name: "B", moves: [{ do: "mark", layer: "bar" }] }] });
    expect(bad.errors?.join(" ")).toContain("mark needs a text layer");
  });
  it("compiles swap, uncover and a curved move, and puts a swapped-in layer in the old one's place", () => {
    const r = compileScene({
      layers: [{ id: "old", kind: "shape", x: 100, y: 100, w: 200, h: 100 }, { id: "new", kind: "shape", x: 0, y: 0, w: 100, h: 50 }, { id: "panel", kind: "shape", x: 500, y: 0, w: 300, h: 200 }, { id: "dot", kind: "shape", x: 0, y: 300, w: 20, h: 20 }],
      beats: [{ name: "A", moves: [{ do: "enter", layer: "old" }, { do: "enter", layer: "panel" }, { do: "enter", layer: "dot" }] }, { name: "B", moves: [{ do: "swap", layer: "old", with: "new" }, { do: "uncover", layer: "panel", dir: "bottom" }, { do: "move", layer: "dot", dx: 300, dy: 0, via: [[150, -100]] }] }],
    });
    expect(r.errors).toBeUndefined();
    expect(r.scene!.props.find((p) => p.id === "new")).toMatchObject({ x: 150, y: 125 });
    const fx = r.scene!.groups[1].effects!;
    expect(fx.map((e) => [e.type, e.target])).toEqual([["hide", "old"], ["show", "new"], ["move", "panel"], ["move", "dot"]]);
    expect(fx[2]).toMatchObject({ trigger: "click", dy: 260 });
    expect(fx[3].via).toEqual([[150, -100]]);
    const bad = compileScene({ layers: [{ id: "a", kind: "shape", x: 0, y: 0, w: 1, h: 1 }, { id: "b", kind: "shape", x: 0, y: 0, w: 1, h: 1 }], beats: [{ name: "A", moves: [{ do: "enter", layer: "b" }, { do: "swap", layer: "a", with: "b" }] }] });
    expect(bad.errors?.join(" ")).toContain('swapped in, so no beat may also enter it');
  });
  it("allows a strike through an image layer", () => {
    const r = compileScene({ layers: base.layers, beats: [{ name: "B", moves: [{ do: "strike", layer: "logo" }] }] });
    expect(r.errors).toBeUndefined();
  });
  it("compiles dim and undim", () => {
    const r = compileScene({ layers: base.layers, beats: [{ name: "B", moves: [{ do: "dim", layer: "logo" }, { do: "undim", layer: "logo" }] }] });
    expect(r.errors).toBeUndefined();
    expect(r.scene!.groups[0].effects!.map((e) => e.type)).toEqual(["dim", "undim"]);
  });
});

import { countText, effectState } from "../src/model/effects";
describe("scale and count state", () => {
  it("formats counts and carries the final text and scale in the state", () => {
    expect(countText({ text: "${n}K", decimals: 1 }, 1500)).toBe("$1,500.0K");
    expect(countText({}, 42)).toBe("42");
    const r = compileScene({ layers: [{ id: "n", kind: "text", text: "0", x: 0, y: 0 }], beats: [{ name: "B", moves: [{ do: "enter", layer: "n" }, { do: "count", layer: "n", from: 0, to: 9, text: "{n}%" }, { do: "scale", layer: "n", to: 1.5 }] }] });
    const st = effectState({ groups: r.scene!.groups, props: r.scene!.props }, 1);
    expect(st.mods.get("n")).toMatchObject({ text: "9%", scale: 1.5 });
  });
});

import { DEFAULT_SCENE_TEMPLATES } from "../src/model/scene";
import { isPinned } from "../src/model/effects";
describe("scene in a template", () => {
  const t = DEFAULT_SCENE_TEMPLATES["scene-dark"];
  it("pins the title (Group 0) and places layers inside the content area", () => {
    const r = compileScene({ title: "Cloud", layers: base.layers.filter((l) => l.id !== "title"), beats: [{ name: "B", moves: [{ do: "enter", layer: "logo" }] }] }, t);
    expect(r.errors).toBeUndefined();
    const title = r.scene!.props.find((p) => p.id === "title")!;
    expect(isPinned(title) && title.kind === "text" && title.text).toBe("Cloud");
    expect(r.scene!.groups.every((g) => !g.props?.includes("title"))).toBe(true);
    expect(r.scene!.props.find((p) => p.id === "logo")).toMatchObject({ x: 10 + t.diagram!.x, y: 10 + t.diagram!.y });
    expect(r.scene!.svg).toContain('fill="#0b1020"');
  });
  it("needs a title and does not let a layer take the title's id", () => {
    expect(compileScene({ layers: base.layers.filter((l) => l.id !== "title"), beats: [{ name: "B", moves: [{ do: "enter", layer: "logo" }] }] }, t).errors![0]).toContain("needs a title");
    const r = compileScene({ title: "x", layers: [{ id: "title", kind: "text", text: "a", x: 0, y: 0 }], beats: [{ name: "b", moves: [{ do: "enter", layer: "title" }] }] }, t);
    expect(r.errors![0]).toContain('cannot be called "title"');
  });
});
