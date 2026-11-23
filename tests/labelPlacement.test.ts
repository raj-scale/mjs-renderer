import { describe, expect, it } from "vitest";
import { lineBox, offsetPlacement, overlapsObstacles, placeLabel, union, type Obstacles, type Rect } from "../src/model/labelPlacement";
import { MAX_LABEL, displayName, emptyMeta, labelVisible, parseMeta, updateGroup, createGroup } from "../src/model/presentation";
import { PEN_COLORS } from "../src/model/drawing";
import { GROUP_PALETTE } from "../src/model/presentation";
import { contrastOnWhite, readableOnWhite } from "../src/ui/colors";

const r = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });
const measure = (s: string) => s.length * 8; // a fixed-width stand-in for the browser's text measuring
const none: Obstacles = { rects: [], points: [] };
const size = { w: 100, h: 30 };

const meets = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const boxOf = (p: { x: number; y: number }): Rect => r(p.x, p.y, p.x + size.w, p.y + size.h);
/** The invariant: nothing the label is placed on may be an obstacle. */
const clear = (p: { x: number; y: number }, o: Obstacles) =>
  !o.rects.some((x) => meets(boxOf(p), x)) && !o.points.some(([px, py]) => px >= p.x && px <= p.x + size.w && py >= p.y && py <= p.y + size.h);

describe("lineBox", () => {
  it("sizes one line of text with padding, collapsing runs of spaces", () => {
    const b = lineBox("hello   world", measure, 24, 4);
    expect(b.text).toBe("hello world");
    expect(b.w).toBe(11 * 8 + 8);
    expect(b.h).toBe(Math.round(24 * 1.2) + 8);
  });
  it("is a single line however long the text", () => {
    const b = lineBox("a very very very very long line of text", measure, 24, 4);
    expect(b.text.includes("\n")).toBe(false);
    expect(b.w).toBeGreaterThan(300);
  });
});

describe("hand placement", () => {
  it("puts the label's centre at the group's centre plus the offset", () => {
    const anchor = r(100, 100, 200, 140); // centre (150, 120)
    const p = offsetPlacement(anchor, size, { dx: 60, dy: -40 });
    expect(p.x + size.w / 2).toBeCloseTo(210, 9);
    expect(p.y + size.h / 2).toBeCloseTo(80, 9);
  });
  it("follows the group when it moves, which is why the offset is relative", () => {
    const a = offsetPlacement(r(0, 0, 100, 40), size, { dx: 0, dy: 80 });
    const b = offsetPlacement(r(300, 200, 400, 240), size, { dx: 0, dy: 80 });
    expect(b.x - a.x).toBe(300);
    expect(b.y - a.y).toBe(200);
  });
  it("tells whether a label covers part of the diagram", () => {
    const o: Obstacles = { rects: [r(500, 500, 600, 560)], points: [[50, 50]] };
    expect(overlapsObstacles(r(520, 520, 620, 550), o)).toBe(true); // on a box
    expect(overlapsObstacles(r(40, 40, 140, 70), o)).toBe(true); // on a line
    expect(overlapsObstacles(r(300, 300, 400, 330), o)).toBe(false);
    expect(overlapsObstacles(r(300, 300, 400, 330), none)).toBe(false);
  });
});

describe("placeLabel", () => {
  const group = r(100, 100, 200, 140);

  it("puts the label right beside the group when the space is free", () => {
    const p = placeLabel(group, size, none);
    expect(p.side).toBe("right");
    expect(p.x).toBeGreaterThan(200);
    expect(p.x - 200).toBeLessThanOrEqual(20); // close
    expect(p.y + size.h / 2).toBeCloseTo(120, 5); // level with the group's middle
  });

  it("moves to another side when the right is taken", () => {
    const o: Obstacles = { rects: [r(210, 60, 400, 200)], points: [] };
    const p = placeLabel(group, size, o);
    expect(p.side).not.toBe("right");
    expect(clear(p, o)).toBe(true);
  });

  it("goes round and takes the nearest free side, however many are blocked", () => {
    const o: Obstacles = { rects: [r(210, 60, 400, 200), r(60, 150, 260, 300), r(-100, 60, 90, 200)], points: [] };
    const p = placeLabel(group, size, o);
    expect(p.side).toBe("above");
    expect(clear(p, o)).toBe(true);
    expect(p.y + size.h).toBeLessThanOrEqual(100); // above the group
  });

  it("keeps clear of thin lines, not just boxes", () => {
    // a vertical line right of the group, from y=0 to y=300
    const points = Array.from({ length: 150 }, (_, i): [number, number] => [230, i * 2]);
    const o: Obstacles = { rects: [], points };
    const p = placeLabel(group, size, o);
    expect(clear(p, o)).toBe(true);
    expect(boxOf(p).right < 230 - 4 || boxOf(p).left > 230 + 4).toBe(true);
  });

  it("slides along a side to dodge an obstacle rather than going far away", () => {
    const o: Obstacles = { rects: [r(205, 90, 300, 112)], points: [] }; // covers only the upper part of the right side
    const p = placeLabel(group, size, o);
    expect(clear(p, o)).toBe(true);
    expect(p.distance).toBeLessThanOrEqual(30);
  });

  it("never overlaps anything, across many random layouts", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let trial = 0; trial < 200; trial++) {
      const rects: Rect[] = Array.from({ length: 25 }, () => {
        const x = rand() * 700 - 100, y = rand() * 500 - 100, w = 20 + rand() * 120, h = 15 + rand() * 60;
        return r(x, y, x + w, y + h);
      });
      const points = Array.from({ length: 300 }, (): [number, number] => [rand() * 700 - 100, rand() * 500 - 100]);
      const o: Obstacles = { rects, points };
      const gx = 150 + rand() * 300, gy = 100 + rand() * 200;
      const anchor = r(gx, gy, gx + 60 + rand() * 80, gy + 30 + rand() * 40);
      const p = placeLabel(anchor, size, o);
      expect(clear(p, o), `trial ${trial} placed ${JSON.stringify(p)}`).toBe(true);
    }
  });

  it("falls back to just outside everything when the group is boxed in", () => {
    // a wall of obstacles all around, far bigger than the search distance
    const o: Obstacles = { rects: [r(-2000, -2000, 2000, 90), r(-2000, 150, 2000, 2000), r(-2000, -2000, 90, 2000), r(210, -2000, 2000, 2000)], points: [] };
    const p = placeLabel(group, size, o);
    expect(p.side).toBe("outside");
    expect(p.x).toBeGreaterThan(2000); // right of the whole diagram
    expect(clear(p, o)).toBe(true);
  });

  it("unions rectangles", () => {
    expect(union([])).toBeNull();
    expect(union([r(0, 0, 10, 10), r(5, -5, 30, 8)])).toEqual(r(0, -5, 30, 10));
  });
});

describe("group label in the data model", () => {
  it("accepts the show switch and a hand-placed offset, and rejects nonsense", () => {
    const g = { id: "a", name: "n", notes: "", elements: [], label: "x", showLabel: false, labelOffset: { dx: 10.5, dy: -20 } };
    const meta = { ...emptyMeta(), groups: [g] };
    expect(parseMeta(JSON.stringify(meta)).groups[0]).toMatchObject({ showLabel: false, labelOffset: { dx: 10.5, dy: -20 } });
    for (const bad of [{ showLabel: "no" }, { labelOffset: { dx: 1 } }, { labelOffset: { dx: "1", dy: 2 } }, { labelOffset: { dx: 1e9, dy: 0 } }, { labelOffset: null }]) {
      expect(() => parseMeta(JSON.stringify({ ...meta, groups: [{ ...g, ...bad }] })), JSON.stringify(bad)).toThrow();
    }
  });

  it("shows a label only when it has text and has not been switched off", () => {
    expect(labelVisible({ label: "x" })).toBe(true);
    expect(labelVisible({ label: "x", showLabel: true })).toBe(true);
    expect(labelVisible({ label: "x", showLabel: false })).toBe(false);
    expect(labelVisible({ label: "   " })).toBe(false);
    expect(labelVisible({})).toBe(false);
  });

  it("stores the switch only when it is off, and the offset only when set", () => {
    let m = createGroup(emptyMeta(), "g", ["n:A"], "a");
    m = updateGroup(m, "a", { label: "Hi", showLabel: false });
    expect(m.groups[0].showLabel).toBe(false);
    m = updateGroup(m, "a", { showLabel: true });
    expect("showLabel" in m.groups[0]).toBe(false); // on is the default, so it is not written
    m = updateGroup(m, "a", { labelOffset: { dx: 12.345, dy: -6.789 } });
    expect(m.groups[0].labelOffset).toEqual({ dx: 12.3, dy: -6.8 }); // rounded to a tenth
    m = updateGroup(m, "a", { name: "other" });
    expect(m.groups[0].labelOffset).toEqual({ dx: 12.3, dy: -6.8 }); // unrelated edits leave it
    m = updateGroup(m, "a", { labelOffset: null });
    expect("labelOffset" in m.groups[0]).toBe(false);
    m = updateGroup(m, "a", { labelOffset: { dx: 99999, dy: -99999 } });
    expect(m.groups[0].labelOffset).toEqual({ dx: 5000, dy: -5000 });
  });

  it("keeps a label to one line", () => {
    const m = updateGroup(createGroup(emptyMeta(), "g", ["n:A"], "a"), "a", { label: "one\ntwo\r\nthree" });
    expect(m.groups[0].label).toBe("one two three");
  });

  it("accepts an optional label of up to the maximum length, and rejects the rest", () => {
    const g = { id: "a", name: "n", notes: "", elements: [], label: "x".repeat(MAX_LABEL) };
    const meta = { ...emptyMeta(), groups: [g] };
    expect(() => parseMeta(JSON.stringify(meta))).not.toThrow();
    expect(() => parseMeta(JSON.stringify({ ...meta, groups: [{ ...g, label: "x".repeat(MAX_LABEL + 1) }] }))).toThrow();
    expect(() => parseMeta(JSON.stringify({ ...meta, groups: [{ ...g, label: 5 }] }))).toThrow();
    expect(() => parseMeta(JSON.stringify({ ...meta, groups: [{ id: "a", name: "n", notes: "", elements: [] }] }))).not.toThrow(); // optional
  });

  it("stores a label, trims it to the maximum, and removes it when emptied", () => {
    let m = createGroup(emptyMeta(), "g", ["n:A"], "a");
    m = updateGroup(m, "a", { label: "Start here" });
    expect(m.groups[0].label).toBe("Start here");
    m = updateGroup(m, "a", { label: "y".repeat(500) });
    expect(m.groups[0].label).toHaveLength(MAX_LABEL);
    expect(MAX_LABEL).toBe(60);
    m = updateGroup(m, "a", { label: "   " });
    expect("label" in m.groups[0]).toBe(false);
    m = updateGroup(m, "a", { label: "again" });
    m = updateGroup(m, "a", { name: "renamed" });
    expect(m.groups[0].label).toBe("again"); // editing something else leaves it alone
  });

  it("falls back to Group N when a group has no name", () => {
    expect(displayName({ name: "Intro" }, 0)).toBe("Intro");
    expect(displayName({ name: "" }, 2)).toBe("Group 3");
    expect(displayName({ name: "   " }, 0)).toBe("Group 1");
  });
});

describe("readable label colors", () => {
  it("keeps a color that is already dark enough", () => {
    expect(readableOnWhite("#111827")).toBe("#111827");
    expect(contrastOnWhite("#111827")).toBeGreaterThan(15);
  });
  it("darkens the group colors and pen colors just enough to read on white, keeping their hue", () => {
    for (const c of [...GROUP_PALETTE, ...PEN_COLORS]) {
      const out = readableOnWhite(c);
      expect(contrastOnWhite(out), `${c} -> ${out}`).toBeGreaterThanOrEqual(4.5);
      const [r0, g0, b0] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
      const [r1, g1, b1] = [1, 3, 5].map((i) => parseInt(out.slice(i, i + 2), 16));
      expect(r1).toBeLessThanOrEqual(r0);
      expect(g1).toBeLessThanOrEqual(g0);
      expect(b1).toBeLessThanOrEqual(b0);
    }
    expect(readableOnWhite("#f59e0b")).not.toBe("#f59e0b"); // the orange is too light as it is
  });
  it("is never lighter than white allows", () => {
    expect(readableOnWhite("#ffffff")).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastOnWhite(readableOnWhite("#ffffff"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("placeLabel bounds and containerBorders (SVG)", () => {
  const anchor = { left: 100, top: 100, right: 200, bottom: 140 };
  it("prefers a place inside the bounds over one just outside them", async () => {
    const { placeLabel } = await import("../src/model/labelPlacement");
    const bounds = { left: 0, top: 0, right: 330, bottom: 300 };
    const at = placeLabel(anchor, { w: 120, h: 32 }, { rects: [anchor], points: [], bounds });
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + 120).toBeLessThanOrEqual(330);
    expect(at.y + 32).toBeLessThanOrEqual(300);
  });
  it("still goes outside when nothing fits inside the bounds, and without bounds nothing changes", async () => {
    const { placeLabel } = await import("../src/model/labelPlacement");
    const tight = { left: 90, top: 90, right: 210, bottom: 150 };
    const a = placeLabel(anchor, { w: 120, h: 32 }, { rects: [anchor], points: [], bounds: tight });
    expect(a.side).toBe("outside");
    const free = placeLabel(anchor, { w: 120, h: 32 }, { rects: [anchor], points: [] });
    expect(free.side).toBe("right");
  });
  it("a shape that encloses two other units becomes a border; one that encloses fewer stays solid", async () => {
    const { containerBorders } = await import("../src/model/labelPlacement");
    const box = (l: number, t: number, r: number, b: number) => ({ left: l, top: t, right: r, bottom: b });
    const boxes = [
      { rect: box(0, 0, 400, 300), owner: "region" },
      { rect: box(20, 20, 120, 80), owner: "a" },
      { rect: box(200, 20, 300, 80), owner: "b" },
      { rect: box(500, 0, 600, 50), owner: "outside" },
    ];
    const out = containerBorders(boxes, 8);
    expect(out).toHaveLength(4 + 3); // region as four strips; a, b, outside whole
    expect(out).toContainEqual({ left: -4, top: 296, right: 404, bottom: 304 }); // the bottom edge, 8 units thick
    expect(containerBorders([{ rect: box(0, 0, 100, 100), owner: "x" }, { rect: box(10, 10, 20, 20), owner: "y" }], 8)).toHaveLength(2); // only one inside: not a container
  });
});
