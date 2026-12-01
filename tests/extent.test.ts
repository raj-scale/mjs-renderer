import { describe, expect, it } from "vitest";
import { extendViewBox, propBox } from "../src/diagram/extent";
import type { Prop } from "../src/model/effects";

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="4 4 200 100" style="max-width: 200px"><g/></svg>';
const text = (x: number, y: number, t = "Hello", fontSize = 20): Prop => ({ id: "t", kind: "text", text: t, x, y, fontSize, color: "#111827" });
const image = (x: number, y: number, w: number, h: number): Prop => ({ id: "i", kind: "image", asset: "a.png", alt: "", x, y, w, h });
const box = (s: string) => /viewBox="([^"]*)"/.exec(s)![1].split(" ").map(Number);

describe("extendViewBox", () => {
  it("leaves the diagram alone with no props or when they are inside it", () => {
    expect(extendViewBox(svg, undefined)).toBe(svg);
    expect(extendViewBox(svg, [])).toBe(svg);
    expect(extendViewBox(svg, [image(10, 10, 50, 50), text(20, 20)])).toBe(svg);
  });

  it("grows to the right and below, never shrinks, and keeps the origin", () => {
    const [x, y, w, h] = box(extendViewBox(svg, [image(250, 120, 60, 40)]));
    expect([x, y]).toEqual([4, 4]);
    expect(x + w).toBeGreaterThanOrEqual(310);
    expect(y + h).toBeGreaterThanOrEqual(160);
  });

  it("grows to the left and above, moving the origin", () => {
    const [x, y] = box(extendViewBox(svg, [image(-50, -30, 20, 20)]));
    expect(x).toBeLessThan(-50);
    expect(y).toBeLessThan(-30);
  });

  it("measures text by its longest line and its line count", () => {
    const b = propBox(text(0, 0, "ab\nlonger line\nc", 10));
    expect(b.right).toBeCloseTo(11 * 10 * 0.62);
    expect(b.bottom).toBeCloseTo(3 * 10 * 1.25);
  });

  it("touches only the viewBox, and ignores an svg without a usable one", () => {
    expect(extendViewBox(svg, [image(250, 0, 10, 10)])).toContain('width="100%"');
    expect(extendViewBox(svg, [image(250, 0, 10, 10)])).toContain("max-width: 200px");
    const none = '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>';
    expect(extendViewBox(none, [image(250, 0, 10, 10)])).toBe(none);
    expect(extendViewBox('<svg viewBox="0 0 0 0"/>', [image(1, 1, 1, 1)])).toBe('<svg viewBox="0 0 0 0"/>');
  });
});
