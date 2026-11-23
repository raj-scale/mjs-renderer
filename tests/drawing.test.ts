import { describe, expect, it } from "vitest";
import {
  DEFAULT_PEN, MAX_WIDTH, MIN_WIDTH, addPoint, clampWidth, distanceToSegment, eraseAt, isValidColor, parseStrokes, pathD,
  sanitizePen, strokeTouches, type Stroke,
} from "../src/model/drawing";

const stroke = (id: string, points: [number, number][], width = 4, color = "#e11d48"): Stroke => ({ id, color, width, points });

describe("pen settings", () => {
  it("accepts only #rrggbb colors", () => {
    expect(isValidColor("#e11d48")).toBe(true);
    expect(isValidColor("#E11D48")).toBe(true);
    for (const bad of ["red", "#fff", "#12345", "#gggggg", "url(x)", "#e11d48;background:red", "", null, 5]) expect(isValidColor(bad), String(bad)).toBe(false);
  });
  it("clamps the width to whole points in range", () => {
    expect(clampWidth(0)).toBe(MIN_WIDTH);
    expect(clampWidth(-5)).toBe(MIN_WIDTH);
    expect(clampWidth(999)).toBe(MAX_WIDTH);
    expect(clampWidth(6.6)).toBe(7);
    expect(clampWidth(NaN)).toBe(DEFAULT_PEN.width);
  });
  it("repairs settings that arrive malformed", () => {
    expect(sanitizePen({ tool: "pen", color: "#2563eb", width: 9 })).toEqual({ tool: "pen", color: "#2563eb", width: 9 });
    expect(sanitizePen({ tool: "laser", color: "javascript:1", width: "x" })).toEqual(DEFAULT_PEN);
    expect(sanitizePen(null)).toEqual(DEFAULT_PEN);
    expect(sanitizePen({ tool: "eraser" }).tool).toBe("eraser");
  });
});

describe("geometry", () => {
  it("measures the distance from a point to a segment", () => {
    expect(distanceToSegment([5, 3], [0, 0], [10, 0])).toBe(3);
    expect(distanceToSegment([-4, 3], [0, 0], [10, 0])).toBe(5); // beyond the end: distance to the end point
    expect(distanceToSegment([2, 2], [1, 1], [1, 1])).toBeCloseTo(Math.SQRT2, 9); // zero-length segment
  });

  it("knows when the eraser touches a stroke, allowing for the pen width", () => {
    const s = stroke("a", [[0, 0], [100, 0]], 10);
    expect(strokeTouches(s, [50, 3], 1)).toBe(true); // inside the pen's own thickness
    expect(strokeTouches(s, [50, 7], 1)).toBe(false); // radius 1 + half width 5 = 6
    expect(strokeTouches(s, [50, 7], 2)).toBe(true);
    expect(strokeTouches(s, [150, 0], 10)).toBe(false);
    expect(strokeTouches(stroke("dot", [[10, 10]], 4), [12, 10], 1)).toBe(true); // a single point is a dot
  });

  it("erases only the strokes it touches and returns the same array when nothing is hit", () => {
    const strokes = [stroke("a", [[0, 0], [100, 0]]), stroke("b", [[0, 200], [100, 200]]), stroke("c", [[50, -50], [50, 50]])];
    expect(eraseAt(strokes, [50, 0], 3).map((s) => s.id)).toEqual(["b"]); // a and c cross there
    expect(eraseAt(strokes, [50, 100], 3)).toBe(strokes);
    expect(eraseAt([], [0, 0], 5)).toEqual([]);
  });

  it("skips points that are too close together", () => {
    let pts: [number, number][] = [[0, 0]];
    pts = addPoint(pts, [0.5, 0], 2) as [number, number][];
    expect(pts).toHaveLength(1);
    pts = addPoint(pts, [3, 0], 2) as [number, number][];
    expect(pts).toHaveLength(2);
  });
});

describe("pathD", () => {
  it("draws a dot, a line, and a smooth curve", () => {
    expect(pathD([])).toBe("");
    expect(pathD([[1, 2]])).toBe("M1 2h0.01");
    expect(pathD([[1, 2], [3, 4]])).toBe("M1 2L3 4");
    const curve = pathD([[0, 0], [10, 10], [20, 0], [30, 10]]);
    expect(curve.startsWith("M0 0Q10 10 15 5")).toBe(true);
    expect(curve.endsWith("L30 10")).toBe(true);
  });
});

describe("parseStrokes", () => {
  const good = stroke("a", [[1, 2], [3, 4]]);
  it("round-trips valid strokes", () => {
    expect(parseStrokes(JSON.stringify([good]))).toEqual([good]);
  });
  it("returns nothing for missing or broken data", () => {
    expect(parseStrokes(null)).toEqual([]);
    expect(parseStrokes("{")).toEqual([]);
    expect(parseStrokes('{"a":1}')).toEqual([]);
  });
  it("drops malformed strokes and keeps the good ones", () => {
    const bad = [
      { ...good, color: "red; x" },
      { ...good, width: -1 },
      { ...good, points: [] },
      { ...good, points: [[1, "2"]] },
      { ...good, points: [[1, Infinity]] },
      { id: 1 },
      "text",
    ];
    expect(parseStrokes(JSON.stringify([good, ...bad, { ...good, id: "z" }])).map((s) => s.id)).toEqual(["a", "z"]);
  });
});
