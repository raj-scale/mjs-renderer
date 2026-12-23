import type { ElementKey, Meta, TrafficSpec } from "./presentation";
import { allElements } from "./tree";
import type { Vec3 } from "./flowMap";

/**
 * The depth view (Phase 45), as pure math. The diagram is drawn as a stack of layers: layer 0 is Group 0 (the always-visible base)
 * and layer N is group N. World units: a layer is 1 high and `aspect` wide, layer i sits at z = i * gap, and the camera looks down -z
 * from in front of the newest layer. A step moves the camera to the newest group; layers away from the focus are blurred.
 */

/** A box in the diagram's own units (the SVG viewBox). */
export interface DiagramBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pose {
  pos: Vec3;
  target: Vec3;
}

export interface DepthOptions {
  /** Vertical field of view in degrees. */
  fov?: number;
  /** The window's width over its height. */
  windowAspect: number;
  /** Distance between two neighbouring layers, in layer heights. */
  gap?: number;
  /** Extra room around the focused box, as a fraction. */
  margin?: number;
  /** The camera sits this far to the side of the target, as a fraction of its distance, so the layers show parallax. */
  yaw?: number;
}

export const DEFAULT_FOV = 38;
export const DEFAULT_GAP = 0.12;

/** The elements of every layer: Group 0 first, then each group in order. A page group (no elements of its own) is an empty layer. */
export function layerKeys(meta: Pick<Meta, "base" | "groups">): ElementKey[][] {
  return [[...(meta.base ?? [])], ...meta.groups.map((g) => allElements(g))];
}

export const layerZ = (i: number, gap = DEFAULT_GAP) => i * gap;

/** A box in diagram units as a centre and size in world units (layer height 1), y up. */
export function toWorld(box: DiagramBox, vb: DiagramBox): { cx: number; cy: number; w: number; h: number } {
  const s = 1 / vb.h;
  return { cx: (box.x + box.w / 2 - (vb.x + vb.w / 2)) * s, cy: -(box.y + box.h / 2 - (vb.y + vb.h / 2)) * s, w: box.w * s, h: box.h * s };
}

/** How far the camera must be from a plane to fit a w by h rectangle (with margin) in a window of the given aspect. */
export function fitDistance(w: number, h: number, fov: number, windowAspect: number, margin = 0.2): number {
  const t = Math.tan((fov * Math.PI) / 360);
  return Math.max((h * (1 + margin)) / 2 / t, (w * (1 + margin)) / 2 / t / windowAspect);
}

/**
 * The camera for a step. `boxes[i]` is layer i's drawn box (null when empty). The target is the centre of the newest non-empty layer at
 * or below `step` (the whole diagram at step 0 or when nothing is drawn yet); the camera is in front of that layer, near enough to fill
 * the window with the group but never farther than the whole diagram needs.
 */
export function poseAt(step: number, boxes: readonly (DiagramBox | null)[], vb: DiagramBox, o: DepthOptions): Pose {
  const fov = o.fov ?? DEFAULT_FOV;
  const gap = o.gap ?? DEFAULT_GAP;
  const top = Math.max(0, Math.min(step, boxes.length - 1));
  let focus: DiagramBox | null = null;
  for (let i = top; i >= 1 && !focus; i--) focus = boxes[i] ?? null;
  const all = toWorld(vb, vb);
  const dAll = fitDistance(all.w, all.h, fov, o.windowAspect, o.margin);
  const f = focus ? toWorld(focus, vb) : { cx: 0, cy: 0, w: all.w, h: all.h };
  const d = Math.min(dAll, Math.max(fitDistance(f.w, f.h, fov, o.windowAspect, o.margin), dAll * 0.3));
  const z = layerZ(top, gap);
  return { target: { x: f.cx, y: f.cy, z }, pos: { x: f.cx - d * (o.yaw ?? 0.16), y: f.cy + d * 0.04, z: z + d } };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The camera between two poses: a quadratic Bezier whose middle control point is pulled back from the layers, so a step swoops out and in
 * instead of sliding in a line. The target moves along a straight line. Both are eased.
 */
export function pathBetween(a: Pose, b: Pose, t: number, pull = 0.6): Pose {
  const u = ease(Math.max(0, Math.min(1, t)));
  const dist = Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z);
  const c = { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2, z: Math.max(a.pos.z, b.pos.z) + dist * pull };
  const q = (k: "x" | "y" | "z") => (1 - u) * (1 - u) * a.pos[k] + 2 * (1 - u) * u * c[k] + u * u * b.pos[k];
  return {
    pos: { x: q("x"), y: q("y"), z: q("z") },
    target: { x: mix(a.target.x, b.target.x, u), y: mix(a.target.y, b.target.y, u), z: mix(a.target.z, b.target.z, u) },
  };
}

export const MAX_LOD = 5;

/** The mipmap level a layer is sampled at: sharp in the focus plane, blurrier the farther it is from it (a cheap depth of field). */
export function blurLod(layerZ_: number, focusZ: number, focusDistance: number, strength = 7, max = MAX_LOD): number {
  return Math.max(0, Math.min(max, (strength * Math.abs(layerZ_ - focusZ)) / Math.max(1e-6, focusDistance)));
}

/** Layers above the current step are not there yet; Group 0 can be switched off. */
export function layerOpacity(i: number, step: number, hideBase = false): number {
  if (i === 0) return hideBase ? 0 : 1;
  return i <= step ? 1 : 0;
}

/** Older layers sink into the background: 1 for the newest, down to `floor`. */
export function layerShade(i: number, step: number, floor = 0.75): number {
  return Math.max(floor, 1 - 0.04 * Math.max(0, step - i));
}

/** The raster size of a layer: as sharp as the screen needs but within a texture budget that shrinks with the layer count. */
export function rasterSize(vb: { w: number; h: number }, layers: number, maxTexture = 8192): { w: number; h: number; scale: number } {
  const cap = Math.min(maxTexture, layers <= 8 ? 3072 : layers <= 16 ? 2048 : 1536);
  const scale = Math.min(2, cap / Math.max(vb.w, vb.h));
  return { w: Math.max(1, Math.round(vb.w * scale)), h: Math.max(1, Math.round(vb.h * scale)), scale };
}

// ---- packets (Phase 46.4): dots that travel along the connectors ----

/** A connector sampled from the SVG, in diagram units, from its tail to its arrowhead. */
export interface PacketEdge {
  /** The connector's element key, and the node key it ends at (both for the traffic settings). */
  key?: string;
  to?: string;
  /** The layer (group) the connector belongs to. */
  layer: number;
  pts: readonly (readonly [number, number])[];
}

export const MAX_PACKETS = 4000;
/** With traffic settings the packets are this far apart at a load of 1, closer than the plain ones because settings are read against short connectors. */
export const TRAFFIC_GAP = 12;
/** The room kept for packets standing in a queue, on top of the moving ones. */
export const MAX_QUEUED = 2000;
/** The gap between two packets standing in a queue, in diagram units. */
export const QUEUE_SPACING = 9;
/** Packets in a pile on a short connector stand closer together, so the whole pile fits on it. */
export const queueSpacing = (run: { length: number; limit: number }) => Math.min(QUEUE_SPACING, (run.length * 0.7) / Math.max(1, run.limit));

export function polylineLength(pts: readonly (readonly [number, number])[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return n;
}

/** The point `d` along a polyline (clamped to its ends). */
export function pointOnPolyline(pts: readonly (readonly [number, number])[], d: number): [number, number] {
  if (pts.length === 0) return [0, 0];
  let left = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= seg || i === pts.length - 1) {
      const u = seg > 0 ? Math.min(1, left / seg) : 0;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    }
    left -= seg;
  }
  return [pts[0]![0], pts[0]![1]];
}

export interface PacketRun {
  edge: number;
  count: number;
  length: number;
  /** Diagram units per second. */
  speed: number;
  /** The newest group's connector: more, faster and brighter. */
  newest: boolean;
  /** The share of packets that fail on the way (0 to 1). */
  errors: number;
  /** Packets per second the node at the end can take from this connector, or undefined for no limit. */
  service?: number;
  /** How many packets can wait in front of the node before the next ones are dropped. */
  limit: number;
  /** Packets per second that reach the end of this connector without failing. */
  arrival: number;
}

export type TrafficMap = Readonly<Record<string, TrafficSpec>> | undefined;

/**
 * How many packets run on each connector at a step. Connectors of layers not yet revealed have none; the newest group's are denser and
 * quicker. One packet per `gap` units of length, at least one on any connector with length, scaled by the connector's `load` and `speed`
 * from the traffic settings. A node's `service` rate is shared by the connectors that end at it. The total never exceeds `cap`.
 */
export function packetPlan(edges: readonly PacketEdge[], step: number, o: { gap?: number; newestGap?: number; speed?: number; cap?: number; traffic?: TrafficMap } = {}): PacketRun[] {
  const gap = o.gap ?? 34, newestGap = o.newestGap ?? 15, speed = o.speed ?? 90, cap = o.cap ?? MAX_PACKETS;
  const runs: PacketRun[] = [];
  const tr = (k: string | undefined) => (k ? o.traffic?.[k] : undefined);
  const meaningful = !!o.traffic && Object.keys(o.traffic).length > 0;
  edges.forEach((e, edge) => {
    if (e.layer > step) return;
    const length = polylineLength(e.pts);
    if (!(length > 0)) return;
    const newest = e.layer === step && step > 0;
    const spec = tr(e.key);
    // with traffic settings the load is the author's to set, so the newest group gets no extra: queues would change when a step moves on
    const boost = newest && !meaningful;
    const spacing = meaningful ? TRAFFIC_GAP : boost ? newestGap : gap;
    const count = Math.max(1, Math.round(Math.floor(length / spacing) * (spec?.load ?? 1)));
    const v = (boost ? speed * 1.5 : speed) * (spec?.speed ?? 1);
    const errors = spec?.errors ?? 0;
    const node = tr(e.to);
    runs.push({ edge, length, newest, count, speed: v, errors, limit: node?.limit ?? 24, service: node?.service, arrival: ((count * v) / length) * (1 - errors) });
  });
  // a node's service rate is shared by the connectors that end at it
  const into = new Map<string, PacketRun[]>();
  for (const r of runs) {
    const to = edges[r.edge]!.to;
    if (to && r.service !== undefined) into.set(to, [...(into.get(to) ?? []), r]);
  }
  for (const rs of into.values()) for (const r of rs) r.service = r.service! / rs.length;
  const total = runs.reduce((n, r) => n + r.count, 0);
  if (total > cap) {
    const k = cap / total;
    for (const r of runs) r.count = Math.max(0, Math.floor(r.count * k));
  }
  return runs;
}

/** Where along its connector a packet is at time `t` seconds: evenly spread, all moving toward the arrowhead, wrapping round `span` (the length it may travel). */
export function packetOffset(run: PacketRun, j: number, t: number, span = run.length): number {
  const spacing = span / Math.max(1, run.count);
  return (((j * spacing + t * run.speed) % span) + span) % span;
}

const frac = (x: number) => x - Math.floor(x);
/** A packet that fails is chosen by its number, so the same packets fail every lap and the share is exact enough over a few of them. */
export const failsOnTheWay = (run: PacketRun, j: number) => frac((j + 1) * 0.6180339887) < run.errors;
/** How far along the (moving part of the) connector a failing packet gets, as a fraction. */
export const failsAt = (j: number) => 0.3 + 0.5 * frac((j + 1) * 0.7548776662);

/** How many packets wait in front of the node at `age` seconds after the connector was revealed: the surplus builds up until the limit. */
export function queueLength(run: PacketRun, age: number): number {
  if (run.service === undefined) return 0;
  return Math.max(0, Math.min(run.limit, Math.floor((run.arrival - run.service) * Math.max(0, age))));
}

export type PacketMood = "moving" | "waiting" | "failed";
export interface PacketState {
  /** Distance along the connector. */
  d: number;
  mood: PacketMood;
  /** 1 full size, falling to 0 as a failed packet goes. */
  scale: number;
}

/** The moving part of a connector: it ends where the queue starts. */
export const movingSpan = (run: PacketRun, queue: number) => Math.max(run.length * 0.25, run.length - queue * queueSpacing(run));

/**
 * The state of moving packet `j` at `t` seconds, `queue` packets waiting. A packet marked to fail goes red and shrinks away partway
 * along; when the queue is full the packets reaching its end are dropped the same way.
 */
export function packetAt(run: PacketRun, j: number, t: number, queue: number): PacketState {
  const span = movingSpan(run, queue);
  const d = packetOffset(run, j, t, span);
  const f = d / span;
  if (failsOnTheWay(run, j)) {
    const at = failsAt(j);
    if (f >= at) return { d, mood: "failed", scale: Math.max(0, 1 - (f - at) / 0.18) };
    return { d, mood: "moving", scale: 1 };
  }
  if (run.service !== undefined && queue >= run.limit && run.arrival > run.service && f > 0.88) return { d, mood: "failed", scale: Math.max(0, 1 - (f - 0.88) / 0.12) };
  return { d, mood: "moving", scale: 1 };
}

/** The distance of waiting packet `i` (0 is the one at the node). */
export const waitingAt = (run: PacketRun, i: number) => run.length - i * queueSpacing(run);
