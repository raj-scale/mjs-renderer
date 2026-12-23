import { describe, expect, it } from "vitest";
import { blurLod, fitDistance, layerKeys, layerOpacity, layerShade, layerZ, pathBetween, poseAt, rasterSize, toWorld } from "../src/model/depth";

const vb = { x: 0, y: 0, w: 800, h: 400 };
const o = { windowAspect: 16 / 9 };

describe("layers", () => {
  it("are Group 0 then one per group, flattening nested elements", () => {
    const k = layerKeys({ base: ["n:A"], groups: [{ id: "1", name: "a", notes: "", elements: ["n:B"] }, { id: "2", name: "p", notes: "", elements: [] }] } as never);
    expect(k).toEqual([["n:A"], ["n:B"], []]);
  });
  it("sit one gap apart", () => expect(layerZ(3, 0.25)).toBeCloseTo(0.75));
  it("appear with the step and Group 0 can be hidden", () => {
    expect([0, 1, 2, 3].map((i) => layerOpacity(i, 2))).toEqual([1, 1, 1, 0]);
    expect(layerOpacity(0, 2, true)).toBe(0);
  });
  it("shade older layers, never below the floor", () => {
    expect(layerShade(3, 3)).toBe(1);
    expect(layerShade(2, 3)).toBeLessThan(1);
    expect(layerShade(0, 40)).toBe(0.75);
  });
});

describe("world units", () => {
  it("make a layer 1 high with y up and the centre at 0", () => {
    expect(toWorld(vb, vb)).toEqual({ cx: 0, cy: -0, w: 2, h: 1 });
    const top = toWorld({ x: 0, y: 0, w: 100, h: 100 }, vb);
    expect(top.cy).toBeGreaterThan(0);
    expect(top.cx).toBeLessThan(0);
    expect(top.h).toBeCloseTo(0.25);
  });
});

describe("poseAt", () => {
  const boxes = [null, { x: 0, y: 0, w: 200, h: 100 }, { x: 600, y: 300, w: 200, h: 100 }, null];
  it("looks at the newest non-empty group, in front of its layer", () => {
    const p = poseAt(2, boxes, vb, o);
    const w = toWorld(boxes[2]!, vb);
    expect(p.target.x).toBeCloseTo(w.cx);
    expect(p.target.y).toBeCloseTo(w.cy);
    expect(p.target.z).toBeCloseTo(layerZ(2));
    expect(p.pos.z).toBeGreaterThan(p.target.z);
  });
  it("falls back to the last drawn group when the step's own layer is empty", () => {
    const p = poseAt(3, boxes, vb, o);
    expect(p.target.x).toBeCloseTo(toWorld(boxes[2]!, vb).cx);
    expect(p.target.z).toBeCloseTo(layerZ(3)); // the camera still moves up the stack
  });
  it("frames the whole diagram at step 0, and never farther than that", () => {
    const p0 = poseAt(0, boxes, vb, o);
    expect(p0.target.x).toBe(0);
    const all = fitDistance(2, 1, 38, o.windowAspect);
    expect(p0.pos.z - p0.target.z).toBeCloseTo(all);
    expect(poseAt(2, boxes, vb, o).pos.z - layerZ(2)).toBeLessThanOrEqual(all + 1e-9);
  });
  it("comes closer for a small group than for a big one", () => {
    const small = poseAt(1, [null, { x: 0, y: 0, w: 100, h: 50 }], vb, o);
    const big = poseAt(1, [null, { x: 0, y: 0, w: 700, h: 380 }], vb, o);
    expect(small.pos.z - small.target.z).toBeLessThan(big.pos.z - big.target.z);
  });
});

describe("pathBetween", () => {
  const a = poseAt(1, [null, { x: 0, y: 0, w: 200, h: 100 }], vb, o);
  const b = poseAt(2, [null, { x: 0, y: 0, w: 200, h: 100 }, { x: 600, y: 300, w: 200, h: 100 }], vb, o);
  it("starts and ends exactly on the poses", () => {
    expect(pathBetween(a, b, 0)).toEqual(a);
    const e = pathBetween(a, b, 1);
    expect(e.pos.x).toBeCloseTo(b.pos.x);
    expect(e.target.z).toBeCloseTo(b.target.z);
  });
  it("swoops back from the layers in the middle", () => {
    const m = pathBetween(a, b, 0.5);
    expect(m.pos.z).toBeGreaterThan(Math.max(a.pos.z, b.pos.z));
  });
  it("clamps t", () => expect(pathBetween(a, b, -1)).toEqual(a));
});

describe("blurLod", () => {
  it("is sharp in the focus plane and grows with distance, up to a limit", () => {
    expect(blurLod(0.4, 0.4, 0.9)).toBe(0);
    expect(blurLod(0.2, 0.4, 0.9)).toBeGreaterThan(0);
    expect(blurLod(0, 0.4, 0.9)).toBeGreaterThan(blurLod(0.2, 0.4, 0.9));
    expect(blurLod(-50, 0.4, 0.9)).toBe(5);
  });
  it("is the same either side of the focus", () => expect(blurLod(0.6, 0.4, 1)).toBeCloseTo(blurLod(0.2, 0.4, 1)));
});

describe("rasterSize", () => {
  it("keeps the aspect, caps at the budget, and shrinks with more layers", () => {
    const few = rasterSize({ w: 4000, h: 2000 }, 4);
    expect(Math.max(few.w, few.h)).toBeLessThanOrEqual(3072);
    expect(few.w / few.h).toBeCloseTo(2, 1);
    expect(rasterSize({ w: 4000, h: 2000 }, 30).w).toBeLessThan(few.w);
    expect(rasterSize({ w: 300, h: 200 }, 3).scale).toBe(2);
  });
});

import { failsAt, failsOnTheWay, movingSpan, MAX_PACKETS, packetAt, packetOffset, packetPlan, pointOnPolyline, polylineLength, queueLength, waitingAt, type PacketRun } from "../src/model/depth";

describe("polylines", () => {
  const pts = [[0, 0], [10, 0], [10, 10]] as const;
  it("measure and interpolate, clamped at the ends", () => {
    expect(polylineLength(pts)).toBe(20);
    expect(pointOnPolyline(pts, 5)).toEqual([5, 0]);
    expect(pointOnPolyline(pts, 15)).toEqual([10, 5]);
    expect(pointOnPolyline(pts, 99)).toEqual([10, 10]);
    expect(pointOnPolyline(pts, -3)).toEqual([0, 0]);
  });
});

describe("packetPlan", () => {
  const line = (layer: number, len: number) => ({ layer, pts: [[0, 0], [len, 0]] as const });
  it("has none on connectors that are not revealed yet, and none on zero-length ones", () => {
    const runs = packetPlan([line(1, 100), line(3, 100), { layer: 1, pts: [[5, 5]] }], 2);
    expect(runs.map((r) => r.edge)).toEqual([0]);
  });
  it("is denser and faster on the newest group's connectors", () => {
    const [old, fresh] = packetPlan([line(1, 300), line(2, 300)], 2);
    expect(fresh!.newest).toBe(true);
    expect(old!.newest).toBe(false);
    expect(fresh!.count).toBeGreaterThan(old!.count);
    expect(fresh!.speed).toBeGreaterThan(old!.speed);
  });
  it("puts at least one packet on a short connector, and Group 0's connectors are never 'newest'", () => {
    expect(packetPlan([line(0, 5)], 0)[0]).toMatchObject({ count: 1, newest: false });
  });
  it("never goes over the cap", () => {
    const runs = packetPlan(Array.from({ length: 50 }, () => line(1, 100000)), 1);
    expect(runs.reduce((n, r) => n + r.count, 0)).toBeLessThanOrEqual(MAX_PACKETS);
  });
});

describe("packetOffset", () => {
  const run = { edge: 0, count: 4, length: 100, speed: 10, newest: false, errors: 0, limit: 24, arrival: 0.4 };
  it("spreads packets evenly and moves them forward, wrapping", () => {
    expect([0, 1, 2, 3].map((j) => packetOffset(run, j, 0))).toEqual([0, 25, 50, 75]);
    expect(packetOffset(run, 0, 2)).toBe(20);
    expect(packetOffset(run, 3, 5)).toBe(25); // 75 + 50 wraps past 100
  });
});

describe("traffic that means something (Phase 48)", () => {
  const edge = (key: string, to: string, len = 340) => ({ key, to, layer: 1, pts: [[0, 0], [len, 0]] as const });
  it("load and speed scale the packets on a connector", () => {
    const [plain] = packetPlan([edge("e:a", "n:b")], 1, { traffic: { "e:x": {} } });
    const [busy] = packetPlan([edge("e:a", "n:b")], 1, { traffic: { "e:a": { load: 3, speed: 0.5 } } });
    expect(busy!.count).toBe(plain!.count * 3);
    expect(busy!.speed).toBeCloseTo(plain!.speed / 2);
  });
  it("arrival is the packets per second that get to the end, without the failing ones", () => {
    const [r] = packetPlan([edge("e:a", "n:b")], 1, { traffic: { "e:a": { errors: 0.5 } } });
    expect(r!.arrival).toBeCloseTo(((r!.count * r!.speed) / 340) * 0.5);
  });
  it("shares a node's service rate between the connectors that end at it", () => {
    const rs = packetPlan([edge("e:a", "n:b"), edge("e:c", "n:b")], 1, { traffic: { "n:b": { service: 4 } } });
    expect(rs.map((r) => r.service)).toEqual([2, 2]);
  });
  it("takes the pile's limit from the node, with a default", () => {
    expect(packetPlan([edge("e:a", "n:b")], 1, { traffic: { "n:b": { service: 1, limit: 7 } } })[0]!.limit).toBe(7);
    expect(packetPlan([edge("e:a", "n:b")], 1)[0]!.limit).toBe(24);
  });
  const slow: PacketRun = { edge: 0, count: 10, length: 300, speed: 90, newest: false, errors: 0, service: 2, limit: 20, arrival: 3 };
  it("the queue grows with the surplus, is capped, and is empty with no service limit or no surplus", () => {
    expect(queueLength(slow, 0)).toBe(0);
    expect(queueLength(slow, 5)).toBe(5);
    expect(queueLength(slow, 100)).toBe(20);
    expect(queueLength({ ...slow, service: undefined }, 50)).toBe(0);
    expect(queueLength({ ...slow, arrival: 1 }, 50)).toBe(0);
  });
  it("the moving part ends where the pile starts", () => {
    expect(movingSpan(slow, 0)).toBe(300);
    expect(movingSpan(slow, 10)).toBeLessThan(300);
    expect(movingSpan(slow, 1000)).toBe(75); // never shorter than a quarter
    expect(waitingAt(slow, 0)).toBe(300);
    expect(waitingAt(slow, 3)).toBeLessThan(300);
  });
  it("a share of the packets equal to the error rate fail, the same ones each time, and shrink away partway along", () => {
    const bad: PacketRun = { ...slow, service: undefined, errors: 0.3, count: 100 };
    const failing = Array.from({ length: 100 }, (_, j) => j).filter((j) => failsOnTheWay(bad, j));
    expect(failing.length).toBeGreaterThan(20);
    expect(failing.length).toBeLessThan(40);
    const j = failing[0]!;
    const at = failsAt(j);
    expect(at).toBeGreaterThanOrEqual(0.3);
    expect(at).toBeLessThanOrEqual(0.8);
    // sweep the lap: before `at` it moves, after it is failed and smaller, and ends gone
    const states = Array.from({ length: 200 }, (_, k) => packetAt(bad, j, k * 0.05, 0));
    expect(states.some((s) => s.mood === "failed" && s.scale > 0 && s.scale < 1)).toBe(true);
    expect(states.some((s) => s.mood === "failed" && s.scale === 0)).toBe(true);
    expect(states.every((s) => s.mood === "moving" || s.mood === "failed")).toBe(true);
    const ok = Array.from({ length: 100 }, (_, k) => k).find((k) => !failsOnTheWay(bad, k))!;
    expect(Array.from({ length: 200 }, (_, k) => packetAt(bad, ok, k * 0.05, 0)).every((s) => s.mood === "moving" && s.scale === 1)).toBe(true);
  });
  it("when the pile is full the packets reaching it are dropped", () => {
    const full = Array.from({ length: 300 }, (_, k) => packetAt(slow, 3, k * 0.05, 20));
    expect(full.some((s) => s.mood === "failed")).toBe(true);
    const roomy = Array.from({ length: 300 }, (_, k) => packetAt(slow, 3, k * 0.05, 5));
    expect(roomy.every((s) => s.mood === "moving")).toBe(true);
  });
});

describe("traffic settings fix the load", () => {
  it("the newest group gets no extra density once traffic is set, so a queue does not change when a step moves on", () => {
    const e = [{ key: "e:a", to: "n:b", layer: 1, pts: [[0, 0], [300, 0]] as const }];
    const t = { "n:b": { service: 1 } };
    expect(packetPlan(e, 1, { traffic: t })[0]).toMatchObject({ count: packetPlan(e, 2, { traffic: t })[0]!.count, speed: packetPlan(e, 2, { traffic: t })[0]!.speed });
    expect(packetPlan(e, 1)[0]!.count).toBeGreaterThan(packetPlan(e, 2)[0]!.count); // with none, the boost stays
  });
});
