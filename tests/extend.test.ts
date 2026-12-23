import fs from "node:fs";
import { describe, expect, test } from "vitest";
import { extendSlide, growSvg, nextNumber, roomFor, unitCount, whyNot } from "../src/model/extend";
import { parseTemplate, serializeTemplate, templateToMeta, isExtensible } from "../src/model/template";
import type { Meta } from "../src/model/presentation";

const where = (n: string) => (fs.existsSync(`samples/project/templates/EDv1/${n}`) ? `EDv1/${n}` : fs.existsSync(`samples/project/templates/EDv2/${n}`) ? `EDv2/${n}` : n);
const load = (n: string) => parseTemplate(fs.readFileSync(`samples/project/templates/${where(n)}/template.yaml`, "utf8"));
const slideOf = (n: string): Meta => ({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...templateToMeta(load(n)), template: { name: n } }) as Meta;
const ok = (r: ReturnType<typeof extendSlide>) => { if ("error" in r) throw new Error(r.error); return r; };
const prop = (m: Meta, id: string) => m.props!.find((p) => p.id === id)!;

describe("the template says what can be added", () => {
  test("it round-trips through the file", () => {
    const t = load("ED-roadmap");
    expect(isExtensible(t)).toBe(true);
    const again = parseTemplate(serializeTemplate(t));
    expect(again.extend).toEqual(t.extend);
  });
  test("a template without extend is not extensible", () => {
    expect(isExtensible(load("ED-big-statement"))).toBe(false);
  });
  test("a mistake in the spec says where", () => {
    const text = fs.readFileSync("samples/project/templates/EDv1/ED-roadmap/template.yaml", "utf8").replace('"unit": ["stage-6"', '"unit": ["nope"');
    expect(() => parseTemplate(text)).toThrow(/Extension "stage".*"nope"/);
  });
});

describe("adding a stage to a fit layout", () => {
  const ext = load("ED-roadmap").extend!.stage!;
  test("the 7th stage is a copy of the 6th, the units close up, and it is a step of its own", () => {
    const m = slideOf("ED-roadmap");
    const r = ok(extendSlide(m, "stage", ext));
    expect(r.grow).toBeUndefined();
    expect(r.added).toEqual(["stage-6-c1", "num-6-c1", "name-6-c1", "desc-6-c1", "link-5-6-c1"]);
    expect(unitCount(r.meta, "stage", ext)).toBe(7);
    const centre = (id: string) => { const p = prop(r.meta, id) as { x: number; w: number }; return p.x + p.w / 2; };
    // seven stages between 260 and 1660
    const pitch = 1400 / 6;
    for (let k = 1; k <= 6; k++) expect(centre(`stage-${k}`)).toBeCloseTo(260 + (k - 1) * pitch, 0);
    expect(centre("stage-6-c1")).toBeCloseTo(1660, 0);
    expect((prop(r.meta, "num-6-c1") as { text: string }).text).toBe("7");
    expect((prop(r.meta, "name-6-c1") as { text: string }).text).toBe("Next");
    // the labels got narrower so neighbours do not overlap
    expect((prop(r.meta, "name-1") as { w: number }).w).toBeCloseTo(260 * pitch / 280, 0);
    // a step of its own, right after the one that held stage 6
    const names = r.meta.groups.map((g) => g.name);
    expect(names.indexOf("Stage 7")).toBe(names.indexOf("Coming up") + 1);
    expect(r.meta.groups.find((g) => g.id === r.groupId)!.props).toEqual(r.added);
    expect(r.meta.template).toEqual({ name: "ED-roadmap", added: { stage: 1 } });
  });
  test("an 8th stage, then no more", () => {
    let m = slideOf("ED-roadmap");
    m = ok(extendSlide(m, "stage", ext)).meta;
    const r = ok(extendSlide(m, "stage", ext));
    const centre = (id: string) => { const p = prop(r.meta, id) as { x: number; w: number }; return p.x + p.w / 2; };
    expect(centre("stage-6-c2")).toBeCloseTo(1660, 0);
    expect(centre("stage-6-c1")).toBeCloseTo(1460, 0);
    expect(centre("stage-1")).toBeCloseTo(260, 0);
    expect((prop(r.meta, "num-6-c2") as { text: string }).text).toBe("8");
    expect(roomFor(r.meta, "stage", ext)).toBe(0);
    expect(whyNot(r.meta, "stage", ext)).toMatch(/at most/);
    expect("error" in extendSlide(r.meta, "stage", ext)).toBe(true);
  });
  test("connectors stretch with the gaps", () => {
    const m = slideOf("ED-roadmap");
    const before = prop(m, "link-1-2") as { x: number; w: number };
    const r = ok(extendSlide(m, "stage", ext));
    const after = prop(r.meta, "link-1-2") as { x: number; w: number };
    expect(after.w).toBeLessThan(before.w); // the gap between two circles is smaller
    expect(after.x + after.w).toBeLessThan(before.x + before.w);
  });
  test("what the presenter changed is kept", () => {
    const m = slideOf("ED-roadmap");
    m.props = m.props!.map((p) => (p.id === "name-1" ? ({ ...p, text: "Discover" } as typeof p) : p));
    const r = ok(extendSlide(m, "stage", ext));
    expect((prop(r.meta, "name-1") as { text: string }).text).toBe("Discover");
  });
  test("it cannot copy a part that was deleted", () => {
    const m = slideOf("ED-roadmap");
    m.props = m.props!.filter((p) => !["stage-6", "num-6", "name-6", "desc-6", "link-5-6"].includes(p.id));
    expect(whyNot(m, "stage", ext)).toMatch(/deleted/);
  });
});

describe("helpers", () => {
  test("nextNumber keeps the width", () => {
    expect(nextNumber("05")).toBe("06");
    expect(nextNumber("#1046")).toBe("#1047");
    expect(nextNumber("9")).toBe("10");
    expect(nextNumber("none")).toBe("none");
  });
  test("growSvg lengthens the canvas and its background", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2576 540" width="2576" height="540"><rect x="0" y="0" width="2576" height="540" fill="#0A0B0F"/></svg>`;
    const g = growSvg(svg, "x", 392);
    expect(g).toContain('viewBox="0 0 2968 540"');
    expect(g).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2968 540" width="2968" height="540"');
    expect(g).toContain('width="2968" height="540" fill');
  });
});

describe("every extensible template in the sample project", () => {
  const names = [...fs.readdirSync("samples/project/templates").filter((n) => !/^EDv\d$/.test(n)), ...fs.readdirSync("samples/project/templates/EDv1"), ...fs.readdirSync("samples/project/templates/EDv2")].filter((n) => isExtensible(load(n)));
  test("there are some", () => expect(names.length).toBeGreaterThanOrEqual(15));
  for (const n of names) {
    const t = load(n);
    for (const [id, ext] of Object.entries(t.extend!)) {
      test(`${n}: ${id} adds up to the most, keeps the units evenly spaced and on the canvas`, () => {
        let m = slideOf(n);
        const groups0 = m.groups.length;
        let grown = 0;
        const room = ext.max - ext.count;
        for (let i = 0; i < room; i++) {
          const r = ok(extendSlide(m, id, ext));
          m = r.meta;
          if (r.grow) grown += r.grow.by;
        }
        expect(m.groups.length).toBe(groups0 + room);
        expect("error" in extendSlide(m, id, ext)).toBe(true);
        const ids = m.props!.map((p) => p.id);
        expect(new Set(ids).size).toBe(ids.length);
        const a = ext.axis;
        const at = (p: any) => (a === "x" ? p.x : p.y);
        // each part of the unit sits at the same distance from its previous copy
        for (const u of ext.unit) {
          const copies = [u, ...Array.from({ length: room }, (_, k) => `${u}-c${k + 1}`)].map((x) => m.props!.find((p) => p.id === x)).filter(Boolean);
          expect(copies.length, u).toBe(room + 1);
          const gaps = copies.slice(1).map((p, i) => at(p) - at(copies[i]));
          for (const g of gaps) expect(Math.abs(g - gaps[0]!), `${u} spacing`).toBeLessThan(0.6);
        }
        // everything is still on the canvas
        const W = t.canvas.width + (a === "x" ? grown : 0), H = t.canvas.height + (a === "y" ? grown : 0);
        for (const p of m.props!) {
          const x = (p as any).x, y = (p as any).y;
          expect(x, `${p.id} x`).toBeGreaterThan(-2);
          expect(y, `${p.id} y`).toBeGreaterThan(-2);
          if ((p as any).w) expect(x + (p as any).w, `${p.id} right edge`).toBeLessThanOrEqual(W + 2);
          if ((p as any).h) expect(y + (p as any).h, `${p.id} bottom edge`).toBeLessThanOrEqual(H + 2);
        }
      });
    }
  }
});
