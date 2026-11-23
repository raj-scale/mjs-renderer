import { describe, expect, it } from "vitest";
import { clipToRect, routeBetween } from "../src/diagram/reposition";

const box = (cx: number, cy: number) => ({ cx, cy, hw: 50, hh: 20 });

describe("reposition geometry", () => {
  it("clips a horizontal line at the box side", () => {
    expect(clipToRect(box(0, 0), 200, 0)).toEqual({ x: 50, y: 0 });
  });
  it("clips a vertical line at the top or bottom", () => {
    expect(clipToRect(box(0, 0), 0, -300)).toEqual({ x: 0, y: -20 });
  });
  it("clips a diagonal at whichever side it hits first", () => {
    const p = clipToRect(box(0, 0), 100, 100);
    expect(p.y).toBeCloseTo(20);
    expect(p.x).toBeCloseTo(20);
  });
  it("does not leave the centre when the target is inside the box", () => {
    expect(clipToRect(box(0, 0), 10, 5)).toEqual({ x: 10, y: 5 });
  });
  it("routes between two boxes edge to edge", () => {
    const r = routeBetween(box(0, 0), box(0, 200));
    expect(r.d).toBe("M0,20L0,180");
    expect(r.mid).toEqual({ x: 0, y: 100 });
  });
});
