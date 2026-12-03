import { describe, expect, it } from "vitest";
import { DEFAULT_HAND, layoutHandwriting, makeHandwriting, restyleHandwriting } from "../src/model/handwriting";
import { HAND_FONTS } from "../src/model/handFont";
import { DrawingPropSchema, MAX_DRAWING_POINTS, MAX_HAND_TEXT, MAX_STROKES, drawingLength } from "../src/model/effects";

const at = { x: 10, y: 20 };

describe("handwritten text", () => {
  it("makes a drawing prop that passes the schema, with the text kept and a pen reveal", () => {
    const p = makeHandwriting("h1", DEFAULT_HAND, "#111827", at)!;
    expect(p.kind).toBe("drawing");
    expect(p.hand).toEqual(DEFAULT_HAND);
    expect(p.reveal?.style).toBe("pen");
    expect(p.strokes.length).toBeGreaterThan(5);
    expect(DrawingPropSchema.safeParse(p).success).toBe(true);
    expect(drawingLength(p)).toBeGreaterThan(100);
  });

  it("keeps every point inside the box and is the same every time for the same text", () => {
    const a = layoutHandwriting(DEFAULT_HAND, "#000000")!, b = layoutHandwriting(DEFAULT_HAND, "#000000")!;
    expect(a).toEqual(b);
    for (const s of a.strokes) for (const [x, y] of s.points) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(a.w);
      expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(a.h);
    }
  });

  it("scales with the size, grows with the text, and a second line makes it taller", () => {
    const one = layoutHandwriting({ text: "Hello", size: 20, font: "print" }, "#000000")!;
    expect(layoutHandwriting({ text: "Hello", size: 40, font: "print" }, "#000000")!.w).toBeGreaterThan(one.w * 1.8);
    expect(layoutHandwriting({ text: "Hello there", size: 20, font: "print" }, "#000000")!.w).toBeGreaterThan(one.w);
    expect(layoutHandwriting({ text: "Hello\nthere", size: 20, font: "print" }, "#000000")!.h).toBeGreaterThan(one.h * 1.6);
  });

  it("has no strokes for text with nothing to draw, and ignores letters the font lacks", () => {
    expect(layoutHandwriting({ text: "   ", size: 20, font: "cursive" }, "#000000")).toBeNull();
    expect(layoutHandwriting({ text: "é", size: 20, font: "cursive" }, "#000000")).toBeNull();
    expect(makeHandwriting("h", { text: "", size: 20, font: "cursive" }, "#000000", at)).toBeNull();
  });

  it("stays inside the stroke and point limits for the longest text, in both styles", () => {
    for (const font of ["cursive", "print"] as const) {
      const worst = Object.entries(HAND_FONTS[font]).sort((x, y) => y[1].s.split(";").length - x[1].s.split(";").length)[0][0];
      for (const text of ["W".repeat(MAX_HAND_TEXT), worst.repeat(MAX_HAND_TEXT), "Hello world, this is handwriting. ".repeat(4)]) {
        const p = makeHandwriting("h", { text, size: 30, font }, "#000000", at)!;
        expect(p.strokes.length).toBeLessThanOrEqual(MAX_STROKES);
        expect(p.strokes.reduce((n, s) => n + s.points.length, 0)).toBeLessThanOrEqual(MAX_DRAWING_POINTS);
        expect(DrawingPropSchema.safeParse(p).success).toBe(true);
      }
    }
  });

  it("restyle writes the new text again in the same place and keeps the color unless it changes", () => {
    const p = makeHandwriting("h", { ...DEFAULT_HAND, text: "Hi" }, "#ff0000", at)!;
    const t = restyleHandwriting(p, { text: "Hi there" }) as any;
    expect(t.hand.text).toBe("Hi there");
    expect(t.w).toBeGreaterThan(p.w);
    expect(t.strokes[0].color).toBe("#ff0000");
    expect(t.x).toBeUndefined();
    expect((restyleHandwriting(p, { color: "#00ff00" }) as any).strokes[0].color).toBe("#00ff00");
    // an empty text keeps the strokes
    const e = restyleHandwriting(p, { text: "" }) as any;
    expect(e.hand.text).toBe("");
    expect(e.strokes).toBeUndefined();
    expect(restyleHandwriting({ ...p, hand: undefined }, { text: "x" })).toBeNull();
  });
});
