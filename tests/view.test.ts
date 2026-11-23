import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, clampZoom, centeredOrigin, centeredScroll, maxScroll, scrollAfterCenteredZoom, easeInOutCubic, glideDuration, revealScrollTarget, scrollAfterZoom, unionRects, zoomFromWheel, type Rect } from "../src/model/view";

describe("zoom", () => {
  it("clamps to the allowed range and survives bad input", () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(NaN)).toBe(1);
  });

  it("zooms in when the wheel scrolls up and out when it scrolls down", () => {
    expect(zoomFromWheel(1, -100)).toBeGreaterThan(1);
    expect(zoomFromWheel(1, 100)).toBeLessThan(1);
    expect(zoomFromWheel(1, 0)).toBe(1);
    expect(zoomFromWheel(MAX_ZOOM, -1000)).toBe(MAX_ZOOM);
    expect(zoomFromWheel(MIN_ZOOM, 1000)).toBe(MIN_ZOOM);
  });
});

describe("scrollAfterZoom", () => {
  it("keeps the content point under the pointer fixed", () => {
    const origin = 24;
    for (const [scroll, point, oldZ, newZ] of [[0, 300, 1, 2], [500, 120, 1.5, 0.5], [40, 0, 1, 4], [900, 700, 2, 2.5]]) {
      const before = (scroll + point - origin) / oldZ;
      const next = scrollAfterZoom(scroll, point, oldZ, newZ, origin);
      const after = (next + point - origin) / newZ;
      expect(after).toBeCloseTo(before, 9);
    }
  });
  it("is unchanged when the zoom does not change", () => {
    expect(scrollAfterZoom(123, 456, 1.25, 1.25, 24)).toBeCloseTo(123, 9);
  });
});

describe("revealScrollTarget", () => {
  const vp = { width: 1000, height: 600 };
  const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

  it("does nothing when the group is already in view", () => {
    expect(revealScrollTarget(rect(100, 100, 400, 300), rect(100, 100, 400, 300), vp, { x: 0, y: 0 })).toBeNull();
  });

  it("does nothing when there is no group", () => {
    expect(revealScrollTarget(null, null, vp, { x: 0, y: 0 })).toBeNull();
  });

  it("centres a group that is below the fold, leaving the other axis alone", () => {
    const t = revealScrollTarget(rect(100, 800, 400, 900), null, vp, { x: 0, y: 0 })!;
    expect(t.x).toBe(0); // horizontally fine already
    expect(t.y).toBe(850 - 300); // group centre (850) moves to the viewport centre (300)
  });

  it("scrolls relative to the current scroll position", () => {
    const t = revealScrollTarget(rect(1200, 100, 1500, 200), null, vp, { x: 400, y: 250 })!;
    expect(t.x).toBe(400 + (1350 - 500));
    expect(t.y).toBe(250); // vertically fine
  });

  it("shows a group that is partly off an edge, using the margin", () => {
    const t = revealScrollTarget(rect(100, 570, 300, 640), null, vp, { x: 0, y: 100 })!; // bottom edge at 640 > 600
    const after = { top: 570 - (t.y - 100), bottom: 640 - (t.y - 100) };
    expect(after.top).toBeGreaterThanOrEqual(48 - 1);
    expect(after.bottom).toBeLessThanOrEqual(600 - 48 + 1);
  });

  it("never scrolls to a negative position", () => {
    const t = revealScrollTarget(rect(-300, -200, -100, -100), null, vp, { x: 50, y: 40 })!;
    expect(t.x).toBeGreaterThanOrEqual(0);
    expect(t.y).toBeGreaterThanOrEqual(0);
  });

  it("when the whole group is too big, brings the nodes into view instead of the long edges", () => {
    const all = rect(100, 100, 300, 2000); // a long edge plus a node far below
    const nodes = rect(100, 1900, 300, 2000);
    const t = revealScrollTarget(all, nodes, vp, { x: 0, y: 0 })!;
    expect(1900 - t.y).toBeGreaterThanOrEqual(48 - 1);
    expect(2000 - t.y).toBeLessThanOrEqual(600 - 48 + 1);
  });

  it("when even the nodes are too big, aligns their start", () => {
    const big = rect(100, 1000, 300, 3000);
    const t = revealScrollTarget(big, big, vp, { x: 0, y: 0 })!;
    expect(t.y).toBe(1000 - 48);
  });

  it("unions rectangles", () => {
    expect(unionRects([])).toBeNull();
    expect(unionRects([rect(0, 0, 10, 10), rect(5, -5, 30, 8)])).toEqual(rect(0, -5, 30, 10));
  });
});

describe("easing and duration", () => {
  it("eases in and out between 0 and 1", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1); // slow start
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9); // slow finish
    let last = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(last); // never goes backwards
      last = v;
    }
  });

  it("glides longer for longer distances, within bounds", () => {
    expect(glideDuration(0)).toBe(450);
    expect(glideDuration(100)).toBe(450);
    expect(glideDuration(600)).toBe(700);
    expect(glideDuration(-600)).toBe(700);
    expect(glideDuration(1_000_000)).toBe(1100);
    expect(glideDuration(800)).toBeGreaterThan(glideDuration(300));
  });
});

describe("centered canvas", () => {
  const pad = 24;

  it("centres a diagram that fits, and starts at the edge of one that overflows", () => {
    expect(centeredOrigin(400, 1000, pad)).toBe(300); // (1000 - 400) / 2
    expect(centeredOrigin(1000, 700, pad)).toBe(pad); // overflows: sits at the padding
    expect(maxScroll(400, 1000, pad)).toBe(0); // fits: nothing to scroll
    expect(maxScroll(1000, 700, pad)).toBe(1000 + 2 * pad - 700);
  });

  it("starts an overflowing diagram with its middle in the middle of the window", () => {
    const size = 1000, vp = 700;
    const s = centeredScroll(size, vp, pad);
    const middleOnPage = centeredOrigin(size, vp, pad) + size / 2;
    expect(middleOnPage - s).toBeCloseTo(vp / 2, 9); // the diagram's middle is at the window's middle
    expect(centeredScroll(400, 1000, pad)).toBe(0);
  });

  it("keeps the content under a point fixed when zooming between sizes, including fit to overflow", () => {
    const vp = 800;
    for (const [oldSize, newSize, scroll, point] of [
      [1000, 2000, 120, 300], // overflow to bigger overflow
      [2000, 1000, 600, 500], // and back
      [500, 1500, 0, 400], //   fits to overflows
      [1500, 400, 350, 400], // overflows to fits (scroll must clamp to 0)
      [600, 900, 0, 0],
    ]) {
      const next = scrollAfterCenteredZoom(scroll, point, oldSize, newSize, vp, pad);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(maxScroll(newSize, vp, pad));
      const before = (scroll + point - centeredOrigin(oldSize, vp, pad)) / oldSize;
      const after = (next + point - centeredOrigin(newSize, vp, pad)) / newSize;
      const maxed = next === maxScroll(newSize, vp, pad) || next === 0;
      if (!maxed) expect(after).toBeCloseTo(before, 9); // exact unless clamped at an edge
    }
  });

  it("zooming a centred diagram about the window centre leaves it centred", () => {
    const vp = 900;
    const old = 1200, next = 2400;
    const s0 = centeredScroll(old, vp, pad);
    const s1 = scrollAfterCenteredZoom(s0, vp / 2, old, next, vp, pad);
    expect(s1).toBeCloseTo(centeredScroll(next, vp, pad), 6);
  });
});
