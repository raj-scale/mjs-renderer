import fs from "node:fs";
import { describe, expect, test } from "vitest";
import { effectProblems, effectState, modifiedProp, type Prop } from "../src/model/effects";
import { MetaSchema } from "../src/model/presentation";
import { animatedSteps, endStateProps, isAnimated, parseTemplate, serializeTemplate, templateToMeta } from "../src/model/template";

// Animated templates (Phase 53): motion in a template's groups becomes the group's effects, and the effects fold into a state per step.
const base = `"title": "T"
"canvas":
  "width": 400
  "height": 200
  "background": "#000000"
elements:
  "needle":
    "kind": "shape"
    "form": "rect"
    "x": 10
    "y": 10
    "w": 20
    "h": 20
    "fill": "#ffffff"
  "read":
    "kind": "text"
    "x": 50
    "y": 10
    "text": "0.00"
    "fontSize": 20
    "color": "#aaaaaa"
  "a":
    "kind": "shape"
    "form": "rect"
    "x": 0
    "y": 100
    "w": 10
    "h": 10
    "fill": "#ffffff"
  "b":
    "kind": "shape"
    "form": "rect"
    "x": 20
    "y": 100
    "w": 10
    "h": 10
    "fill": "#ffffff"
groups:
  "layer":
    "name": "Layer"
    "elements": ["a", "b"]
  "tick-1":
    "name": "Tick 1"
    "elements": []
    "motion":
      "go":
        "type": "move"
        "target": "needle"
        "dx": 100
        "duration": 0.6
      "say":
        "type": "settext"
        "target": "read"
        "text": "0.20"
        "delay": 0.6
      "paint":
        "type": "recolor"
        "target": "read"
        "color": "#ff6b81"
  "tick-2":
    "name": "Tick 2"
    "elements": []
    "motion":
      "go":
        "type": "move"
        "target": "needle"
        "dx": 100
      "focus":
        "type": "dim"
        "target": "@layer"
      "run":
        "type": "travel"
        "target": "needle"
`;
describe("animated templates", () => {
  test("motion is read, written and recognised", () => {
    const t = parseTemplate(base.replace('"type": "travel"', '"type": "pulse"'));
    expect(isAnimated(t)).toBe(true);
    expect(animatedSteps(t)).toBe(2);
    expect(t.groups["tick-1"]!.motion!.go).toMatchObject({ type: "move", dx: 100, duration: 0.6 });
    const again = parseTemplate(serializeTemplate(t));
    expect(again.groups["tick-1"]!.motion).toEqual(t.groups["tick-1"]!.motion);
    expect(isAnimated(parseTemplate(base.split("groups:")[0]))).toBe(false);
  });
  test("a motion that points at nothing, or has a bad value, is refused", () => {
    expect(() => parseTemplate(base.replace('"target": "needle"\n        "dx": 100\n        "duration": 0.6', '"target": "nope"\n        "dx": 100'))).toThrow(/not in the template/);
    expect(() => parseTemplate(base.replace('"color": "#ff6b81"', '"color": "red"'))).toThrow(/color/);
    expect(() => parseTemplate(base.replace('"type": "move"', '"type": "spin"'))).toThrow();
  });
  test("a slide gets the motion as effects, and @group becomes one effect per element", () => {
    const t = parseTemplate(base.replace('"type": "travel"', '"type": "pulse"'));
    const meta = templateToMeta(t);
    const g1 = meta.groups.find((g) => g.id === "tick-1")!, g2 = meta.groups.find((g) => g.id === "tick-2")!;
    expect(g1.effects!.map((e) => e.type)).toEqual(["move", "settext", "recolor"]);
    expect(g1.effects![0]).toMatchObject({ target: "needle", dx: 100, duration: 0.6, timing: "with" });
    expect(g2.effects!.filter((e) => e.type === "dim").map((e) => e.target)).toEqual(["a", "b"]);
    MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...meta });
  });
  test("the state at a step adds the moves up, keeps the last words and colour, and dims", () => {
    const t = parseTemplate(base);
    const m = templateToMeta(t);
    const at = (n: number) => effectState({ groups: m.groups, props: m.props }, n);
    expect(at(1).mods.size).toBe(0);
    expect(at(2).mods.get("needle")).toMatchObject({ dx: 100, dim: false });
    expect(at(2).mods.get("read")).toMatchObject({ text: "0.20", color: "#ff6b81" });
    expect(at(3).mods.get("needle")!.dx).toBe(200);
    expect(at(3).mods.get("a")!.dim).toBe(true);
    expect([...at(3).travel.keys()]).toEqual(["needle"]);
    expect(at(2).travel.size).toBe(0);
  });
  test("modifiedProp moves, re-words and re-colours; the end state is the still", () => {
    const t = parseTemplate(base.replace('"type": "travel"', '"type": "pulse"'));
    const end = endStateProps(t);
    const needle = end.find((p) => p.id === "needle")!, read = end.find((p) => p.id === "read")!;
    expect(needle.x).toBe(210);
    expect(read).toMatchObject({ text: "0.20", color: "#ff6b81" });
    const p: Prop = { id: "s", kind: "shape", form: "rect", x: 1, y: 2, w: 3, h: 4, fill: "#ffffff", alt: "" };
    expect(modifiedProp(p, { dx: 5, dy: 6, dim: false, color: "#000000" })).toMatchObject({ x: 6, y: 8, fill: "#000000" });
  });
  test("effect problems name a motion on the wrong kind of prop", () => {
    const t = parseTemplate(base);
    const m = templateToMeta(t);
    const bad = { ...m, groups: m.groups.map((g) => (g.id === "tick-1" ? { ...g, effects: [...g.effects!, { id: "x", type: "settext" as const, target: "needle", timing: "with" as const, delay: 0, duration: 1, text: "hi" }] } : g)) };
    expect(effectProblems(bad as never, new Set()).map((p) => p.message)).toContain("Changing the words works on a text prop.");
  });
});
describe("the shipped animated templates (EDv3)", () => {
  const names = fs.readdirSync("samples/project/templates/EDv3");
  test("there are four", () => expect(names.length).toBe(4));
  for (const n of names) {
    test(`${n} is animated, has the teaching mechanics and a valid slide`, () => {
      const text = fs.readFileSync(`samples/project/templates/EDv3/${n}/template.yaml`, "utf8");
      const t = parseTemplate(text);
      expect(isAnimated(t)).toBe(true);
      expect(animatedSteps(t)).toBeGreaterThanOrEqual(5);
      expect(Object.keys(t.elements)).toEqual(expect.arrayContaining(["rail-text", "ladder-1", "probe-text"]));
      const meta = templateToMeta(t);
      MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...meta });
      const ids = new Set((meta.props ?? []).map((p) => p.id));
      for (const g of meta.groups) for (const e of g.effects ?? []) expect(ids.has(e.target), `${g.id}/${e.id} -> ${e.target}`).toBe(true);
      expect(effectProblems(meta as never, new Set())).toEqual([]);
      const total = meta.groups.reduce((a, g) => a + (g.effects?.length ?? 0), 0);
      expect(total).toBeGreaterThan(10);
      expect(text.toUpperCase()).not.toContain("#B6FF3B");
    });
  }
  test("the gauge ends on 0.80, good, with the pointer at 0.8 and the rail at step 5", () => {
    const t = parseTemplate(fs.readFileSync("samples/project/templates/EDv3/ED3-metric-gauge/template.yaml", "utf8"));
    const end = endStateProps(t);
    const get = (id: string) => end.find((p) => p.id === id)!;
    expect(get("result")).toMatchObject({ text: "0.80", color: "#3DDC97" });
    expect(get("zone")).toMatchObject({ text: "GOOD" });
    expect(get("marker").x).toBe(108 + 4 * 336);
    expect(get("rail-text")).toMatchObject({ text: "STEP 05 / 05" });
    expect([...Array(50)].map((_, i) => (get(`dot-${i + 1}`) as { fill: string }).fill).filter((c) => c === "#3DDC97").length).toBe(40);
  });
});
