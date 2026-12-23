import { describe, expect, it } from "vitest";
import { lintStep, newFindings, type Unit } from "../src/model/lint";

const canvas = { w: 1600, h: 900 };
const box = (id: string, x: number, y: number, w: number, h: number, more: Partial<Unit> = {}): Unit => ({ id, kind: "box", rect: { x, y, w, h }, text: true, ...more });
const line = (id: string, pts: [number, number][]): Unit => ({ id, kind: "line", rect: { x: 0, y: 0, w: 1, h: 1 }, samples: pts });
const run = (units: Unit[]) => lintStep({ step: 1, name: "s", units }, canvas);
const across = (y: number, x0: number, x1: number): [number, number][] => { const o: [number, number][] = []; for (let x = x0; x <= x1; x += 4) o.push([x, y]); return o; };

describe("lintStep", () => {
  it("passes a clean row of cards", () => {
    expect(run([box("a", 100, 100, 200, 60), box("b", 400, 100, 200, 60), line("e", across(130, 300, 400))])).toEqual([]);
  });
  it("reports two cards that overlap, once", () => {
    const f = run([box("a", 100, 100, 200, 60), box("b", 250, 120, 200, 60)]);
    expect(f.map((x) => x.code)).toEqual(["overlap"]);
    expect(f[0].items).toEqual(["a", "b"]);
  });
  it("lets a label sit inside a card, and a card inside a panel", () => {
    expect(run([box("card", 100, 100, 300, 100), box("label", 120, 110, 100, 20), box("panel", 80, 80, 400, 200, { text: false })])).toEqual([]);
  });
  it("ignores a touch and a hairline", () => {
    expect(run([box("a", 100, 100, 200, 60), box("b", 300, 100, 200, 60), box("c", 100, 158, 200, 60)])).toEqual([]);
  });
  it("ignores layered shapes that carry no words", () => {
    expect(run([box("bar", 100, 100, 200, 60, { text: false }), box("cover", 150, 140, 200, 60, { text: false })])).toEqual([]);
  });
  it("reports an arrow that runs through a card, but not one that ends at its edge or sits under a small label", () => {
    const card = box("card", 400, 100, 200, 100);
    expect(run([card, line("through", across(150, 300, 700))]).map((x) => x.code)).toEqual(["crosses"]);
    expect(run([card, line("ends", across(150, 200, 399))])).toEqual([]);
    expect(run([box("pill", 450, 140, 80, 24), line("under", across(150, 400, 600))])).toEqual([]);
  });
  it("does not check an arrow against a container or a round shape", () => {
    const inner = [box("n1", 120, 120, 100, 50), box("n2", 120, 200, 100, 50)];
    expect(run([box("group", 100, 100, 300, 200, { text: false }), ...inner, line("e", across(180, 130, 210))])).toEqual([]);
    expect(run([box("dia", 400, 100, 200, 100, { curved: true }), line("e", across(150, 300, 700))])).toEqual([]);
  });
  it("reports things that reach past the slide, but not a backdrop", () => {
    expect(run([box("title", -30, 20, 400, 60)]).map((x) => x.code)).toEqual(["outside"]);
    expect(run([box("bg", -5, -5, 1610, 910, { text: false })])).toEqual([]);
  });
  it("reports text that sticks out of the card it sits in", () => {
    const card = box("card", 100, 100, 200, 60, { shapes: { x: 100, y: 100, w: 200, h: 60 }, texts: { x: 110, y: 120, w: 260, h: 20 } });
    expect(run([card]).map((x) => x.code)).toEqual(["overflow"]);
    const fits = box("ok", 100, 300, 200, 60, { shapes: { x: 100, y: 300, w: 200, h: 60 }, texts: { x: 110, y: 320, w: 150, h: 20 } });
    expect(run([fits])).toEqual([]);
  });
});

describe("newFindings", () => {
  it("lists a finding once, at the step it first shows", () => {
    const a = lintStep({ step: 1, name: "one", units: [box("a", 100, 100, 200, 60), box("b", 250, 120, 200, 60)] }, canvas);
    const b = lintStep({ step: 2, name: "two", units: [box("a", 100, 100, 200, 60), box("b", 250, 120, 200, 60)] }, canvas);
    expect(newFindings([...a, ...b]).map((f) => f.step)).toEqual([1]);
  });
});
