import { describe, expect, it } from "vitest";
import { curveD, pathD } from "../src/model/drawing";
import { PropSchema, shapePoints } from "../src/model/effects";
import { elementToProp, parseTemplate, serializeTemplate, TemplateElementSchema } from "../src/model/template";
import { drawProp } from "../src/ui/propLayer";

describe("polygon shapes", () => {
  it("have preset corners, and a polygon uses its own", () => {
    expect(shapePoints("triangle")).toHaveLength(3);
    expect(shapePoints("diamond")).toHaveLength(4);
    expect(shapePoints("chevron")).toHaveLength(6);
    expect(shapePoints("rect")).toBeNull();
    expect(shapePoints("ellipse")).toBeNull();
    expect(shapePoints("polygon")).toBeNull(); // no points: a plain box
    expect(shapePoints("polygon", [[0, 0], [1, 0], [0.5, 1]])).toHaveLength(3);
  });
  it("are drawn as a polygon scaled into the box, and their shadow follows", () => {
    const prop = PropSchema.parse({ id: "t", kind: "shape", form: "triangle", x: 100, y: 200, w: 80, h: 60, fill: "#336699", shadow: { dx: 5, dy: 5, color: "#999999" } });
    const g = drawProp(prop, {});
    const polys = [...g.querySelectorAll("polygon")];
    expect(polys).toHaveLength(2);
    expect(polys[1]!.getAttribute("points")).toBe("140,200 180,260 100,260");
    expect(polys[0]!.getAttribute("points")).toBe("145,205 185,265 105,265"); // the shadow, behind
  });
  it("keep a polygon's own points through the schema, and refuse a badly shaped list", () => {
    const ok = PropSchema.parse({ id: "p", kind: "shape", form: "polygon", points: [[0, 0], [1, 0], [0.5, 1]], x: 0, y: 0, w: 10, h: 10 });
    expect(ok.kind === "shape" && ok.points).toHaveLength(3);
    expect(PropSchema.safeParse({ id: "p", kind: "shape", form: "polygon", points: [[0, 0], [1, 0]], x: 0, y: 0, w: 10, h: 10 }).success).toBe(false);
  });
  it("read and write in a template, as a flat list of fractions", () => {
    const text = `title: "T"\ncanvas:\n  width: 400\n  height: 300\n  background: "#ffffff"\nelements:\n  tri:\n    kind: "shape"\n    form: "polygon"\n    points: [0.5, 0, 1, 1, 0, 1]\n    x: 10\n    y: 10\n    w: 100\n    h: 80\n    fill: "#ff0000"\n`;
    const t = parseTemplate(text);
    const el = t.elements.tri!;
    expect(el.kind === "shape" && el.points).toEqual([0.5, 0, 1, 1, 0, 1]);
    expect(parseTemplate(serializeTemplate(t))).toEqual(t);
    const prop = elementToProp("tri", el);
    expect(prop.kind === "shape" && prop.points).toEqual([[0.5, 0], [1, 1], [0, 1]]);
    expect(TemplateElementSchema.safeParse({ kind: "shape", form: "polygon", points: [0, 0, 1], x: 0, y: 0, w: 1, h: 1 }).success).toBe(false);
  });
});

describe("curved lines", () => {
  it("curveD passes through every point with cubic segments; two points stay straight", () => {
    const d = curveD([[0, 0], [50, 40], [100, 0]]);
    expect(d.startsWith("M0 0C")).toBe(true);
    expect((d.match(/C/g) ?? []).length).toBe(2);
    expect(d.endsWith("100 0")).toBe(true);
    expect(curveD([[0, 0], [10, 10]])).toBe(pathD([[0, 0], [10, 10]]));
  });
  it("a smooth template line becomes a smooth drawing and draws curved", () => {
    const e = TemplateElementSchema.parse({ kind: "line", points: [0, 0, 50, 40, 100, 0], color: "#111111", width: 3, arrow: true, smooth: true });
    const prop = elementToProp("c", e);
    expect(prop.kind === "drawing" && prop.smooth).toBe(true);
    const g = drawProp(prop, {});
    expect(g.querySelector("path")!.getAttribute("d")).toContain("C");
    expect(g.querySelector("[data-dp-arrowhead]")).not.toBeNull();
  });
  it("a line without smooth is as before", () => {
    const prop = elementToProp("l", TemplateElementSchema.parse({ kind: "line", points: [0, 0, 50, 40, 100, 0] }));
    expect(prop.kind === "drawing" && prop.smooth).toBeUndefined();
    expect(drawProp(prop, {}).querySelector("path")!.getAttribute("d")).not.toContain("C");
  });
});
