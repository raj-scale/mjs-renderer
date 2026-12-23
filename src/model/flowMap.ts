// Flow map (Phase 43, DESIGN.md section 30). Pure: no DOM, no Three.js. A flow is a line of stages (flow.ts: stageAt), and this file
// turns it into runs (contiguous stretches that share a stage), a layout of one plane per run, and the camera poses to look at them.
// Nothing here is stored: it is all derived from the host's groups and the page counts.
import { identity, outOf, stageAt, totalSteps, transitionBetween, type PageCounts, type Stage } from "./flow";
import { displayName, type Group, type Meta, type TransitionOut } from "./presentation";

/** A contiguous stretch of the flat timeline on one stage. A host that comes back after a page is a new run. */
export interface StageRun {
  /** Position in the list of runs. */
  index: number;
  stage: Stage;
  /** The first and last flat position of the run (inclusive). `from` is the entry step of a page. */
  from: number;
  to: number;
  /** Presses of Next inside the run (`to - from`): a page's own groups, or the host groups after the first position. */
  steps: number;
  /** How this run goes out when the flow moves on (the default is fade). Absent on the last run. */
  out?: TransitionOut;
  /** Seconds the change to the next run takes, when the page group sets it. */
  duration?: number;
}

/** The runs of a flow, in order. They cover every flat position 0..total exactly once. */
export function stageRuns(host: Meta, counts: PageCounts): StageRun[] {
  const total = totalSteps(host, counts);
  const runs: StageRun[] = [];
  let startStage = stageAt(host, counts, 0);
  let from = 0;
  for (let p = 1; p <= total + 1; p++) {
    const here = p <= total ? stageAt(host, counts, p) : null;
    if (here && identity(here) === identity(startStage)) continue;
    const to = p - 1;
    runs.push({ index: runs.length, stage: startStage, from, to, steps: to - from });
    if (here) {
      startStage = here;
      from = p;
    }
  }
  // how each run goes out, which is how the stage it ends on goes out when moving forward
  for (let i = 0; i < runs.length - 1; i++) {
    const change = transitionBetween(host, counts, runs[i].to, runs[i + 1].from);
    runs[i].out = outOf(host, runs[i].stage);
    if (change?.duration !== undefined) runs[i].duration = change.duration;
  }
  return runs;
}

/** The index of the run that holds flat position `p` (clamped to the first and last run). */
export function runAt(runs: readonly StageRun[], p: number): number {
  if (runs.length === 0) return 0;
  const i = runs.findIndex((r) => p >= r.from && p <= r.to);
  if (i >= 0) return i;
  return p < runs[0].from ? 0 : runs.length - 1;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FlowLayoutOptions {
  /** Vertical field of view of the camera, in degrees. */
  fov?: number;
  /** Width over height of the window; a plane is as wide as the window, so a flat camera fits it exactly. */
  aspect?: number;
  /** Most planes in a row; further planes wrap onto the next row. The layout uses fewer columns when that makes the pages larger. */
  maxColumns?: number;
  /** Space between neighbouring planes as a fraction of a plane (width across, height down). */
  gap?: number;
  /** How far back every other plane sits, in page heights, so the map reads as a scene. */
  depthStagger?: number;
  /** Extra room round the overview, as a fraction. */
  margin?: number;
  /** How much larger (or smaller) each page is drawn, by run (1 or absent is the normal size). The grid makes room: the others keep their size, and the overview pulls back, so they look smaller. */
  scales?: readonly number[];
}

export interface FlowLayout {
  fov: number;
  aspect: number;
  /** A plane's size, in page heights (the height is 1). */
  plane: { w: number; h: number };
  /** The centre of each run's plane. All planes face the same way (+z). */
  planes: Vec3[];
  /** The camera for each run at rest: straight in front of its plane, filling the window. */
  rest: Vec3[];
  /** The camera that shows every plane. */
  overview: Vec3;
  /** How much each plane is scaled about its centre (all 1 without `scales`). */
  scale: number[];
}

export const MIN_PAGE_SCALE = 0.6;
export const MAX_PAGE_SCALE = 3;

const DEFAULTS = { fov: 40, aspect: 16 / 9, maxColumns: 4, gap: 0.12, depthStagger: 0.35, margin: 0.08 };

const halfTan = (fovDeg: number) => Math.tan((fovDeg * Math.PI) / 360);

/** Planes on a grid, a flat camera for each, and an overview camera. `count` is the number of runs. */
export function flowLayout(count: number, options: FlowLayoutOptions = {}): FlowLayout {
  const o = { ...DEFAULTS, ...options };
  const n = Math.max(0, Math.trunc(count));
  const plane = { w: o.aspect, h: 1 };
  const stepX = plane.w * (1 + o.gap);
  const stepY = plane.h * (1 + o.gap);
  // the number of columns that lets the camera come closest (so the pages are largest): a few pages in one row would leave the window
  // mostly empty above and below. `maxColumns` is only a cap; on a tie the wider layout wins.
  const fitOf = (c: number) => Math.max((Math.ceil(n / c) - 1) * stepY + plane.h, ((c - 1) * stepX + plane.w) / o.aspect);
  const cap = Math.max(1, Math.min(n || 1, Math.trunc(o.maxColumns)));
  let cols = cap;
  for (let c = cap - 1; c >= 1; c--) if (fitOf(c) < fitOf(cols) - 1e-9) cols = c;
  const rows = Math.max(1, Math.ceil(n / cols));
  const scale = Array.from({ length: n }, (_, i) => {
    const v = options.scales?.[i];
    return typeof v === "number" && Number.isFinite(v) ? Math.max(MIN_PAGE_SCALE, Math.min(MAX_PAGE_SCALE, v)) : 1;
  });
  // each column is as wide as its widest page and each row as tall as its tallest, so a bigger page pushes its neighbours aside
  const colW = Array.from({ length: cols }, (_, c) => Math.max(...scale.filter((_, i) => i % cols === c), 0) * plane.w);
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...scale.filter((_, i) => Math.floor(i / cols) === r), 0) * plane.h);
  const gapX = plane.w * o.gap, gapY = plane.h * o.gap;
  const totalW = colW.reduce((a, b) => a + b, 0) + (cols - 1) * gapX;
  const totalH = rowH.reduce((a, b) => a + b, 0) + (rows - 1) * gapY;
  const colX: number[] = [], rowY: number[] = [];
  colW.reduce((at, w, c) => (colX[c] = at + w / 2 - totalW / 2, at + w + gapX), 0);
  rowH.reduce((at, h, r) => (rowY[r] = -(at + h / 2 - totalH / 2), at + h + gapY), 0);
  const planes: Vec3[] = Array.from({ length: n }, (_, i) => ({ x: colX[i % cols] ?? 0, y: rowY[Math.floor(i / cols)] ?? 0, z: -(i % 2) * o.depthStagger }));
  const rest = planes.map((p, i) => ({ x: p.x, y: p.y, z: p.z + (plane.h * scale[i]) / (2 * halfTan(o.fov)) }));
  const t = halfTan(o.fov);
  const halfW = totalW / 2;
  const halfH = totalH / 2;
  // the front planes are at z = 0; the others are further away, so they project inside whatever fits the front ones
  const overview = { x: 0, y: 0, z: Math.max(halfH / t, halfW / (t * o.aspect)) * (1 + o.margin) };
  return { fov: o.fov, aspect: o.aspect, plane, planes, rest, overview, scale };
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * The camera on its way from pose `a` to pose `b` (`t` from 0 to 1): eased, and pulled back in the middle by `arc` page heights so the
 * move shows the space between the pages. It is exactly `a` at 0 and exactly `b` at 1, so it rests flat at both ends.
 */
export function cameraBetween(a: Vec3, b: Vec3, t: number, arc = 0.8): Vec3 {
  const u = clamp01(t);
  if (u === 0) return { ...a };
  if (u === 1) return { ...b };
  const e = smooth(u);
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, z: a.z + (b.z - a.z) * e + arc * Math.sin(Math.PI * u) };
}

/**
 * Where a world point lands on a camera that looks down -z: x and y in -1..1 across the window (y up), and whether it is in front of
 * the camera. For tests and for hit-testing the map; the browser does the real projection.
 */
export function ndc(point: Vec3, camera: Vec3, fov: number, aspect: number): { x: number; y: number; inFront: boolean } {
  const dz = camera.z - point.z;
  if (dz <= 0) return { x: 0, y: 0, inFront: false };
  const t = halfTan(fov);
  return { x: (point.x - camera.x) / dz / (t * aspect), y: (point.y - camera.y) / dz / t, inFront: true };
}

/** One place to jump to inside a run: a flat position and what it reveals. */
export interface RunItem {
  pos: number;
  /** `start`: a host's step 0; `entry`: a page's entry step (the page group's own narration); `group`: a group of the stage. */
  kind: "start" | "entry" | "group";
  name: string;
  /** The group it reveals (absent for `start`); `index` is its position in its own presentation. */
  group?: Group;
  index?: number;
}

/**
 * The positions inside a run, in order, each with the flat position that reveals it. A page run starts with its entry step and then
 * has one item per group of the page (`pageMeta`); a host run has the host groups it reaches, and the very first one starts with
 * step 0. Unknown page contents (not loaded) leave only the entry.
 */
export function runItems(host: Meta, pageMeta: Meta | undefined, run: StageRun): RunItem[] {
  if (run.stage.kind === "page") {
    const stage = run.stage;
    const own = host.groups.find((g) => g.id === stage.groupId);
    const items: RunItem[] = [{ pos: run.from, kind: "entry", name: own ? displayName(own, host.groups.indexOf(own)) : stage.name, group: own }];
    (pageMeta?.groups ?? []).slice(0, run.steps).forEach((g, k) => items.push({ pos: run.from + 1 + k, kind: "group", name: displayName(g, k), group: g, index: k }));
    return items;
  }
  const first = run.stage.step; // host groups reached at `from`; 0 only for the very first run
  const items: RunItem[] = [];
  if (first === 0) items.push({ pos: run.from, kind: "start", name: "Start" });
  const lead = first === 0 ? 1 : 0; // the first run needs one press to reveal its first group
  for (let k = 0; k < run.steps + (first === 0 ? 0 : 1); k++) {
    const index = (first === 0 ? 0 : first - 1) + k;
    const g = host.groups[index];
    if (g) items.push({ pos: run.from + lead + k, kind: "group", name: displayName(g, index), group: g, index });
  }
  return items;
}

/**
 * How run `i` goes into run `i + 1`, as the player does it: a thumbnail only when the next stage is a page, otherwise a fade.
 * Null for the last run.
 */
export function transitionAfter(runs: readonly StageRun[], i: number): { effect: TransitionOut["effect"]; duration?: number } | null {
  const run = runs[i];
  const next = runs[i + 1];
  if (!run || !next) return null;
  const effect = run.out?.effect === "thumbnail" && next.stage.kind !== "page" ? "fade" : (run.out?.effect ?? "fade");
  return { effect, ...(run.duration !== undefined ? { duration: run.duration } : {}) };
}

// ---- Plain CSS 3D (Phase 43.3) ----
// The camera only ever translates and always looks down -z (see `flowLayout`), so a scene needs no Three.js: a container with CSS
// `perspective`, a scene element moved by the camera, and each plane moved to its place. World units are page heights, so one unit is
// `viewH` pixels. These strings are what the browser multiplies out; `ndc` is the same projection done by hand, and tests keep them equal.

/** The CSS `perspective` (px) for a vertical field of view: the eye's distance to the plane at z = 0 when a plane fills the window. */
export const cssPerspective = (fov: number, viewH: number): number => viewH / (2 * halfTan(fov));

/**
 * The `transform` of the scene element (centred in the window, `transform-style: preserve-3d`): moves the world so the camera is at
 * the origin of the eye. A plane at the camera's depth and position then sits at translateZ(0), i.e. at scale 1.
 */
export const cssSceneTransform = (camera: Vec3, fov: number, viewH: number): string =>
  `translate3d(${-camera.x * viewH}px, ${camera.y * viewH}px, ${cssPerspective(fov, viewH) - camera.z * viewH}px)`;

/** The `transform` of a plane's element, which is centred on the scene element (negative margins of half its size). CSS y points down. */
export const cssPlaneTransform = (plane: Vec3, viewH: number): string => `translate3d(${plane.x * viewH}px, ${-plane.y * viewH}px, ${plane.z * viewH}px)`;

// ---- Connectors between stages (Phase 43.6) ----

/** A line from one stage's plane to the next, in world units, with its ends on the planes' edges. */
export interface FlowLink {
  from: number;
  to: number;
  a: Vec3;
  b: Vec3;
}

/**
 * The connectors of a layout: run `i` to run `i + 1`. Each runs between the edges that face each other, picked by the direction the
 * next plane lies in (compared in units of the plane, so a wide plane does not favour left and right): right to left across a row,
 * bottom to top down a column, and the same edges either way for a diagonal step to the next row.
 */
export function flowLinks(layout: Pick<FlowLayout, "planes" | "plane"> & { scale?: number[] }): FlowLink[] {
  const { planes, plane } = layout;
  const out: FlowLink[] = [];
  for (let i = 0; i + 1 < planes.length; i++) {
    const p = planes[i];
    const q = planes[i + 1];
    const sp = layout.scale?.[i] ?? 1, sq = layout.scale?.[i + 1] ?? 1;
    const dx = (q.x - p.x) / plane.w;
    const dy = (q.y - p.y) / plane.h;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const sx = Math.sign(dx) || 1;
    const sy = Math.sign(dy) || 1;
    out.push(
      horizontal
        ? { from: i, to: i + 1, a: { x: p.x + (sx * plane.w * sp) / 2, y: p.y, z: p.z }, b: { x: q.x - (sx * plane.w * sq) / 2, y: q.y, z: q.z } }
        : { from: i, to: i + 1, a: { x: p.x, y: p.y + (sy * plane.h * sp) / 2, z: p.z }, b: { x: q.x, y: q.y - (sy * plane.h * sq) / 2, z: q.z } },
    );
  }
  return out;
}

/** The point a fraction `t` of the way along a link (a pulse travelling from one stage to the next). `t` outside 0..1 is clamped. */
export function pointAlong(link: Pick<FlowLink, "a" | "b">, t: number): Vec3 {
  const u = clamp01(t);
  return { x: link.a.x + (link.b.x - link.a.x) * u, y: link.a.y + (link.b.y - link.a.y) * u, z: link.a.z + (link.b.z - link.a.z) * u };
}
