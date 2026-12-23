import { describe, expect, it } from "vitest";
import { emptyMeta, type Meta } from "../src/model/presentation";
import { newPageGroup, setHostOut, totalSteps, updatePage } from "../src/model/flow";
import { cameraBetween, cssPerspective, cssPlaneTransform, cssSceneTransform, flowLayout, flowLinks, ndc, pointAlong, runAt, runItems, stageRuns, transitionAfter } from "../src/model/flowMap";

const plain = (id: string) => ({ id, name: id, notes: "", elements: ["n:" + id] });
const host = (...gs: Meta["groups"]): Meta => ({ ...emptyMeta(), groups: gs });
const counts = { B: 2, C: 1 };
// a, [B: entry + 2], b, [C: entry + 1]
const flow = host(plain("a"), newPageGroup("pB", "B", "B"), plain("b"), newPageGroup("pC", "C", "C"));

describe("stageRuns", () => {
  it("a host with no page groups is one run", () => {
    const h = host(plain("a"), plain("b"));
    expect(stageRuns(h, {})).toEqual([{ index: 0, stage: { kind: "host", step: 0 }, from: 0, to: 2, steps: 2 }]);
  });
  it("splits a flow where the stage changes, and the host that comes back is a new run", () => {
    const runs = stageRuns(flow, counts);
    expect(runs.map((r) => [r.stage.kind, r.from, r.to])).toEqual([
      ["host", 0, 1],
      ["page", 2, 4], // B: entry, then its two groups
      ["host", 5, 5], // b
      ["page", 6, 7], // C: entry, then its one group
    ]);
    expect(runs.map((r) => r.steps)).toEqual([1, 2, 0, 1]);
  });
  it("covers every flat position exactly once", () => {
    const runs = stageRuns(flow, counts);
    const seen = new Set<number>();
    for (const r of runs) for (let p = r.from; p <= r.to; p++) {
      expect(seen.has(p)).toBe(false);
      seen.add(p);
    }
    expect(seen.size).toBe(totalSteps(flow, counts) + 1);
  });
  it("two page groups for the same page are two runs", () => {
    const h = host(newPageGroup("p1", "B", "B"), newPageGroup("p2", "B", "B"));
    const runs = stageRuns(h, { B: 1 });
    expect(runs.map((r) => (r.stage.kind === "page" ? r.stage.groupId : "host"))).toEqual(["host", "p1", "p2"]);
  });
  it("says how each run goes out and leaves the last one without", () => {
    let h = updatePage(flow, "pB", { out: { effect: "thumbnail" }, duration: 1.5 });
    h = setHostOut(h, { effect: "thumbnail", corner: "tl" });
    const runs = stageRuns(h, counts);
    expect(runs[0].out).toEqual({ effect: "thumbnail", corner: "tl" }); // the host goes out as a thumbnail
    expect(runs[0].duration).toBe(1.5); // the page being entered carries the length
    expect(runs[1].out).toEqual({ effect: "thumbnail" });
    expect(runs[2].out).toEqual({ effect: "thumbnail", corner: "tl" });
    expect(runs[3].out).toBeUndefined();
  });
  it("an empty host is a single run", () => {
    expect(stageRuns(host(), {})).toHaveLength(1);
  });
});

describe("runAt", () => {
  const runs = stageRuns(flow, counts);
  it("finds the run holding a position", () => {
    expect([0, 1, 2, 4, 5, 6, 7].map((p) => runAt(runs, p))).toEqual([0, 0, 1, 1, 2, 3, 3]);
  });
  it("clamps outside the timeline", () => {
    expect(runAt(runs, -3)).toBe(0);
    expect(runAt(runs, 99)).toBe(3);
    expect(runAt([], 4)).toBe(0);
  });
});

describe("flowLayout", () => {
  it("makes one plane and one flat camera per run", () => {
    const l = flowLayout(6);
    expect(l.planes).toHaveLength(6);
    expect(l.rest).toHaveLength(6);
  });
  it("a rest camera fits its plane exactly and looks straight at it", () => {
    const l = flowLayout(5, { aspect: 1.5 });
    l.planes.forEach((p, i) => {
      expect(l.rest[i].x).toBe(p.x);
      expect(l.rest[i].y).toBe(p.y);
      const tl = ndc({ x: p.x - l.plane.w / 2, y: p.y + l.plane.h / 2, z: p.z }, l.rest[i], l.fov, l.aspect);
      const br = ndc({ x: p.x + l.plane.w / 2, y: p.y - l.plane.h / 2, z: p.z }, l.rest[i], l.fov, l.aspect);
      expect([tl.x, tl.y, br.x, br.y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([-1, 1, 1, -1]);
    });
  });
  it("the overview shows every corner of every plane", () => {
    for (const n of [1, 2, 4, 5, 9, 13]) {
      const l = flowLayout(n);
      for (const p of l.planes) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const v = ndc({ x: p.x + (sx * l.plane.w) / 2, y: p.y + (sy * l.plane.h) / 2, z: p.z }, l.overview, l.fov, l.aspect);
        expect(v.inFront).toBe(true);
        expect(Math.abs(v.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(v.y)).toBeLessThanOrEqual(1);
      }
    }
  });
  it("no two planes overlap in the overview, so each can be clicked", () => {
    for (const n of [2, 5, 9, 13]) {
      const l = flowLayout(n);
      const rect = (p: (typeof l.planes)[number]) => {
        const a = ndc({ x: p.x - l.plane.w / 2, y: p.y + l.plane.h / 2, z: p.z }, l.overview, l.fov, l.aspect);
        const b = ndc({ x: p.x + l.plane.w / 2, y: p.y - l.plane.h / 2, z: p.z }, l.overview, l.fov, l.aspect);
        return { l: a.x, r: b.x, t: a.y, b: b.y };
      };
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = rect(l.planes[i]);
        const b = rect(l.planes[j]);
        const apart = a.r <= b.l || b.r <= a.l || a.b >= b.t || b.b >= a.t;
        expect(apart, `planes ${i} and ${j} of ${n}`).toBe(true);
      }
    }
  });
  it("uses the columns that make the pages largest: three pages go two by two, not in one small row", () => {
    const cols = (n: number, o = {}) => new Set(flowLayout(n, o).planes.map((p) => p.x)).size;
    expect(cols(1)).toBe(1);
    expect(cols(2)).toBe(2);
    expect(cols(3)).toBe(2);
    expect(cols(4)).toBe(2);
    expect(cols(9)).toBe(3);
    expect(cols(6, { maxColumns: 1 })).toBe(1); // the cap still holds
    // and the pages are big on screen: each plane takes at least 40% of the window's width (in one row of three it would be under a third)
    for (const n of [2, 3, 4]) {
      const l = flowLayout(n);
      const p = l.planes[0];
      const a = ndc({ x: p.x - l.plane.w / 2, y: p.y, z: p.z }, l.overview, l.fov, l.aspect);
      const b = ndc({ x: p.x + l.plane.w / 2, y: p.y, z: p.z }, l.overview, l.fov, l.aspect);
      expect((b.x - a.x) / 2, `${n} pages`).toBeGreaterThan(0.4);
    }
  });
  it("wraps onto rows after the column limit and handles zero or fractional counts", () => {
    const l = flowLayout(6, { maxColumns: 3 });
    expect(new Set(l.planes.map((p) => p.y)).size).toBe(2);
    expect(flowLayout(0).planes).toEqual([]);
    expect(flowLayout(2.9).planes).toHaveLength(2);
  });
});

describe("cameraBetween", () => {
  const a = { x: 0, y: 0, z: 1.4 };
  const b = { x: 2, y: -1, z: 1.1 };
  it("is exactly the two poses at the ends, so the camera rests flat", () => {
    expect(cameraBetween(a, b, 0)).toEqual(a);
    expect(cameraBetween(a, b, 1)).toEqual(b);
    expect(cameraBetween(a, b, -4)).toEqual(a);
    expect(cameraBetween(a, b, 7)).toEqual(b);
    expect(cameraBetween(a, b, Number.NaN)).toEqual(a);
  });
  it("pulls back in the middle by the arc, and never tilts", () => {
    const mid = cameraBetween(a, b, 0.5, 0.8);
    expect(mid.z).toBeCloseTo((a.z + b.z) / 2 + 0.8, 9);
    expect(mid.x).toBeCloseTo(1, 9);
    expect(mid.y).toBeCloseTo(-0.5, 9);
  });
  it("moves monotonically across (x never goes backwards)", () => {
    let prev = -Infinity;
    for (let t = 0; t <= 1; t += 0.05) {
      const x = cameraBetween(a, b, t).x;
      expect(x).toBeGreaterThanOrEqual(prev);
      prev = x;
    }
  });
});

describe("ndc", () => {
  it("is the centre for a point straight ahead and not in front when behind the camera", () => {
    expect(ndc({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3 }, 40, 1.6)).toEqual({ x: 0, y: 0, inFront: true });
    expect(ndc({ x: 0, y: 0, z: 5 }, { x: 0, y: 0, z: 3 }, 40, 1.6).inFront).toBe(false);
  });
});

describe("runItems", () => {
  const B: Meta = { ...emptyMeta(), groups: [plain("b1"), plain("b2")] };
  const runs = stageRuns(flow, counts);
  const view = (i: number, page?: Meta) => runItems(flow, page, runs[i]).map((it) => [it.pos, it.kind, it.name]);
  it("a first host run starts at step 0 and reveals its groups one press later", () => {
    expect(view(0)).toEqual([[0, "start", "Start"], [1, "group", "a"]]);
  });
  it("a page run starts with its entry, named after the page group, then has the page's groups", () => {
    expect(view(1, B)).toEqual([[2, "entry", "B"], [3, "group", "b1"], [4, "group", "b2"]]);
    expect(view(1)).toEqual([[2, "entry", "B"]]); // page not loaded
  });
  it("a host run that comes back shows the group it was entered by", () => {
    expect(view(2)).toEqual([[5, "group", "b"]]);
  });
  it("every item's position lies in its run, and a group's item reveals that group", () => {
    const pages: Record<string, Meta> = { B, C: { ...emptyMeta(), groups: [plain("c1")] } };
    for (const r of runs) {
      const items = runItems(flow, r.stage.kind === "page" ? pages[r.stage.name] : undefined, r);
      for (const it of items) {
        expect(it.pos).toBeGreaterThanOrEqual(r.from);
        expect(it.pos).toBeLessThanOrEqual(r.to);
      }
      expect(new Set(items.map((i) => i.pos)).size).toBe(items.length);
    }
  });
  it("names an unnamed group by its position", () => {
    const h = host({ ...plain("x"), name: "" });
    expect(runItems(h, undefined, stageRuns(h, {})[0]).map((i) => i.name)).toEqual(["Start", "Group 1"]);
  });
});

describe("transitionAfter", () => {
  it("is null after the last run", () => {
    const runs = stageRuns(flow, counts);
    expect(transitionAfter(runs, 3)).toBeNull();
    expect(transitionAfter(runs, 9)).toBeNull();
  });
  it("is a fade by default and carries the page group's length", () => {
    const h = updatePage(flow, "pB", { duration: 1.2 });
    const runs = stageRuns(h, counts);
    expect(transitionAfter(runs, 0)).toEqual({ effect: "fade", duration: 1.2 });
  });
  it("a thumbnail only shows when the next stage is a page", () => {
    let h = setHostOut(flow, { effect: "thumbnail" });
    h = updatePage(h, "pB", { out: { effect: "thumbnail" } });
    const runs = stageRuns(h, counts);
    expect(transitionAfter(runs, 0)?.effect).toBe("thumbnail"); // host -> page B
    expect(transitionAfter(runs, 1)?.effect).toBe("fade"); // page B -> host: a plain fade
    expect(transitionAfter(runs, 2)?.effect).toBe("thumbnail"); // host -> page C
  });
});

describe("plain CSS 3D agrees with the model's projection", () => {
  const nums = (t: string) => (/translate3d\(([-\d.e]+)px, ([-\d.e]+)px, ([-\d.e]+)px\)/.exec(t) ?? []).slice(1).map(Number);
  // what the browser does: a point at CSS depth t from the plane at the eye's focal distance p lands at x * p / (p - t)
  const project = (corner: { x: number; y: number }, plane: { x: number; y: number; z: number }, cam: { x: number; y: number; z: number }, fov: number, viewH: number) => {
    const p = cssPerspective(fov, viewH);
    const [sx, sy, sz] = nums(cssSceneTransform(cam, fov, viewH));
    const [px, py, pz] = nums(cssPlaneTransform(plane, viewH));
    const x = sx + px + corner.x, y = sy + py + corner.y, t = sz + pz;
    return { x: (x * p) / (p - t), y: (y * p) / (p - t) };
  };
  it("a rest camera puts its plane at depth 0 (scale 1) and the plane fills the window exactly", () => {
    const l = flowLayout(5, { aspect: 1.5 });
    const viewH = 800, viewW = 1200;
    l.planes.forEach((pl, i) => {
      const tl = project({ x: -viewW / 2, y: -viewH / 2 }, pl, l.rest[i], l.fov, viewH);
      const br = project({ x: viewW / 2, y: viewH / 2 }, pl, l.rest[i], l.fov, viewH);
      expect([tl.x, tl.y, br.x, br.y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([-600, -400, 600, 400]);
    });
  });
  it("matches ndc for any camera, including the overview and a pose in the middle of a fly", () => {
    const l = flowLayout(6);
    const viewH = 900, viewW = viewH * l.aspect;
    const cams = [l.overview, cameraBetween(l.rest[0], l.rest[3], 0.4), l.rest[2]];
    for (const cam of cams) for (const pl of l.planes) for (const [sx, sy] of [[-1, -1], [1, 1], [1, -1]]) {
      const got = project({ x: (sx * viewW) / 2, y: (sy * viewH) / 2 }, pl, cam, l.fov, viewH);
      const want = ndc({ x: pl.x + (sx * l.plane.w) / 2, y: pl.y - (sy * l.plane.h) / 2, z: pl.z }, cam, l.fov, l.aspect);
      expect(got.x).toBeCloseTo((want.x * viewW) / 2, 6);
      expect(got.y).toBeCloseTo((-want.y * viewH) / 2, 6); // ndc y points up, CSS y down
    }
  });
});

describe("flowLinks", () => {
  it("has one link between each pair of neighbouring stages, in order", () => {
    expect(flowLinks(flowLayout(1))).toEqual([]);
    expect(flowLinks(flowLayout(0))).toEqual([]);
    expect(flowLinks(flowLayout(5)).map((l) => [l.from, l.to])).toEqual([[0, 1], [1, 2], [2, 3], [3, 4]]);
  });
  it("runs from the facing edge of a plane to the facing edge of the next: right to left across a row", () => {
    const l = flowLayout(2, { depthStagger: 0 });
    const [k] = flowLinks(l);
    expect(k.a.x).toBeCloseTo(l.planes[0].x + l.plane.w / 2, 9);
    expect(k.b.x).toBeCloseTo(l.planes[1].x - l.plane.w / 2, 9);
    expect(k.a.y).toBeCloseTo(l.planes[0].y, 9);
    expect(k.b.y).toBeCloseTo(l.planes[1].y, 9);
  });
  it("goes bottom to top down a column", () => {
    const l = flowLayout(3, { maxColumns: 1 });
    const links = flowLinks(l);
    expect(links[0].a.y).toBeCloseTo(l.planes[0].y - l.plane.h / 2, 9);
    expect(links[0].b.y).toBeCloseTo(l.planes[1].y + l.plane.h / 2, 9);
    expect(links[0].a.x).toBeCloseTo(l.planes[0].x, 9);
  });
  it("every end lies on the edge of its own plane, and no link starts inside another plane", () => {
    for (const n of [2, 3, 4, 7, 9]) {
      const l = flowLayout(n);
      for (const k of flowLinks(l)) for (const [end, i] of [[k.a, k.from], [k.b, k.to]] as const) {
        const p = l.planes[i];
        const onX = Math.abs(Math.abs(end.x - p.x) - l.plane.w / 2) < 1e-9 && Math.abs(end.y - p.y) <= l.plane.h / 2 + 1e-9;
        const onY = Math.abs(Math.abs(end.y - p.y) - l.plane.h / 2) < 1e-9 && Math.abs(end.x - p.x) <= l.plane.w / 2 + 1e-9;
        expect(onX || onY, `link ${k.from}->${k.to} of ${n}`).toBe(true);
        expect(end.z).toBe(p.z);
      }
    }
  });
  it("a diagonal step to the next row still joins facing edges", () => {
    const l = flowLayout(3, { depthStagger: 0 }); // two by two: 0 top left, 1 top right, 2 bottom left
    const k = flowLinks(l)[1]; // 1 -> 2: one step left and one step down
    expect(Math.abs(k.a.x - l.planes[1].x)).toBeCloseTo(l.plane.w / 2, 9); // leaves by a side edge
    expect(Math.abs(k.b.x - l.planes[2].x)).toBeCloseTo(l.plane.w / 2, 9); // arrives at a side edge
  });
});

describe("pointAlong", () => {
  const link = { a: { x: 0, y: 0, z: 0 }, b: { x: 4, y: -2, z: 1 } };
  it("is the ends at 0 and 1, the middle at one half, and clamps", () => {
    expect(pointAlong(link, 0)).toEqual(link.a);
    expect(pointAlong(link, 1)).toEqual(link.b);
    expect(pointAlong(link, 0.5)).toEqual({ x: 2, y: -1, z: 0.5 });
    expect(pointAlong(link, -3)).toEqual(link.a);
    expect(pointAlong(link, 9)).toEqual(link.b);
    expect(pointAlong(link, Number.NaN)).toEqual(link.a);
  });
});

describe("flowLayout with page scales", () => {
  it("is the same layout when every scale is 1", () => {
    const a = flowLayout(5, { aspect: 1.6, depthStagger: 0 });
    const b = flowLayout(5, { aspect: 1.6, depthStagger: 0, scales: [1, 1, 1, 1, 1] });
    expect(b.planes).toEqual(a.planes);
    expect(b.overview).toEqual(a.overview);
  });
  it("a bigger page pushes its neighbours aside and the overview pulls back, so the others look smaller", () => {
    const a = flowLayout(4, { aspect: 1.6, depthStagger: 0 });
    const b = flowLayout(4, { aspect: 1.6, depthStagger: 0, scales: [2, 1, 1, 1] });
    expect(b.scale[0]).toBe(2);
    expect(b.planes[1].x - b.planes[0].x).toBeGreaterThan(a.planes[1].x - a.planes[0].x);
    expect(b.overview.z).toBeGreaterThan(a.overview.z);
    // on screen a normal page shrinks (it is as big as before but the camera is farther away), the big one grows
    expect(1 / b.overview.z).toBeLessThan(1 / a.overview.z);
    expect(2 / b.overview.z).toBeGreaterThan(1 / a.overview.z);
  });
  it("clamps silly scales", () => {
    expect(flowLayout(2, { scales: [50, -3] }).scale).toEqual([3, 0.6]);
  });
});
