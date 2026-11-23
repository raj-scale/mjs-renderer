import { describe, expect, it } from "vitest";
import { MIN_H, MIN_W, clampBox, parseBox } from "../src/model/window";

const screen = { w: 1400, h: 900 };

describe("clampBox", () => {
  it("leaves a window that is on screen alone", () => {
    expect(clampBox({ x: 100, y: 80, w: 400, h: 300 }, screen)).toEqual({ x: 100, y: 80, w: 400, h: 300 });
  });
  it("keeps the top-left corner reachable when dragged past any edge", () => {
    const left = clampBox({ x: -5000, y: 100, w: 400, h: 300 }, screen);
    expect(left.x + left.w).toBeGreaterThanOrEqual(60); // 60 px of the window stay on screen on the left
    const right = clampBox({ x: 9000, y: 100, w: 400, h: 300 }, screen);
    expect(right.x).toBeLessThanOrEqual(screen.w - 60);
    expect(clampBox({ x: 100, y: -300, w: 400, h: 300 }, screen).y).toBe(0); // the title bar never goes above the top
    expect(clampBox({ x: 100, y: 5000, w: 400, h: 300 }, screen).y).toBeLessThanOrEqual(screen.h - 60);
  });
  it("limits the size to the screen and a sensible minimum", () => {
    expect(clampBox({ x: 0, y: 0, w: 99999, h: 99999 }, screen)).toMatchObject({ w: screen.w, h: screen.h });
    expect(clampBox({ x: 0, y: 0, w: 10, h: 10 }, screen)).toMatchObject({ w: MIN_W, h: MIN_H });
  });
  it("copes with a screen smaller than the minimum window", () => {
    const b = clampBox({ x: 50, y: 50, w: 400, h: 300 }, { w: 200, h: 100 });
    expect(b.w).toBe(MIN_W);
    expect(b.h).toBe(MIN_H);
  });
});

describe("parseBox", () => {
  it("reads a saved box", () => {
    expect(parseBox('{"x":10,"y":20,"w":300,"h":200}')).toEqual({ x: 10, y: 20, w: 300, h: 200 });
  });
  it("ignores anything that is not four finite numbers", () => {
    for (const bad of [null, "", "{", "[]", "null", '{"x":1}', '{"x":"1","y":2,"w":3,"h":4}', '{"x":1,"y":2,"w":3,"h":null}', '{"x":1e999,"y":2,"w":3,"h":4}']) {
      expect(parseBox(bad), String(bad)).toBeNull();
    }
  });
});
