// Page groups (Phase 41, DESIGN.md section 28): a presentation's sequence may contain groups that show another
// presentation. Everything here is pure: what is on stage is a function of the flat position in the combined sequence.
import { DEFAULT_THUMB_CORNER, DEFAULT_THUMB_SIZE, MAX_PAGE_FADE, MAX_THUMB_SIZE, MIN_PAGE_FADE, MIN_THUMB_SIZE, nextColor, newId, sameName, validateName, type Meta, type PageRef, type ThumbCorner, type TransitionOut } from "./presentation";

/** How many groups each page (by library name, case-insensitive) has. A page that is missing is absent or undefined. */
export type PageCounts = ReadonlyMap<string, number> | Record<string, number | undefined>;

export type Stage =
  | { kind: "host"; /** groups of the host reached, page groups counted, so it indexes `host.groups` the way a step does without pages */ step: number }
  | { kind: "page"; groupId: string; name: string; /** groups of the page revealed (0 at entry) */ step: number };

const countOf = (counts: PageCounts, name: string): number => {
  if (counts instanceof Map) {
    for (const [k, v] of counts) if (sameName(k, name)) return v;
    return 0;
  }
  const rec = counts as Record<string, number | undefined>;
  const key = Object.keys(rec).find((k) => sameName(k, name));
  return (key && rec[key]) || 0;
};

/** Steps a group costs: one for a plain group; for a page group, the entry step plus one per group of the page. */
export const groupCost = (g: Meta["groups"][number], counts: PageCounts): number => (g.page ? 1 + countOf(counts, g.page.name) : 1);

/** The last flat position: 0 is the start, and each step after it adds one. */
export const totalSteps = (host: Meta, counts: PageCounts): number => host.groups.reduce((n, g) => n + groupCost(g, counts), 0);

const clamp = (p: number, max: number) => Math.max(0, Math.min(max, Math.trunc(p) || 0));

/** What is on stage at flat position `p` (clamped). Position 0 is the host's own step 0. */
export function stageAt(host: Meta, counts: PageCounts, p: number): Stage {
  let left = clamp(p, totalSteps(host, counts));
  let stage: Stage = { kind: "host", step: 0 };
  for (const [at, g] of host.groups.entries()) {
    if (left === 0) break;
    if (!g.page) {
      left--;
      stage = { kind: "host", step: at + 1 };
      continue;
    }
    const n = countOf(counts, g.page.name);
    const inside = Math.min(left - 1, n); // 0 at entry
    left -= 1 + inside;
    stage = { kind: "page", groupId: g.id, name: g.page.name, step: inside };
  }
  return stage; // a plain group after a page group set `stage` back to the host above
}

/** The flat position at which the page group `groupId` is entered (its entry step), or null when there is no such group. */
export function entryPosition(host: Meta, counts: PageCounts, groupId: string): number | null {
  let p = 0;
  for (const g of host.groups) {
    if (g.id === groupId) return g.page ? p + 1 : null;
    p += groupCost(g, counts);
  }
  return null;
}

/** How a stage goes out: a page's setting is on its page group, the host's is `Meta.transitionOut`. Fade when nothing is set. */
export function outOf(host: Meta, st: Stage): TransitionOut {
  const set = st.kind === "host" ? host.transitionOut : host.groups.find((g) => g.id === st.groupId)?.page?.out;
  return set ?? { effect: "fade" };
}

/**
 * The thumbnail on screen at flat position `p` (Phase 42): when the stage is a page that came in after a stage whose transition out is
 * the thumbnail, that earlier stage as it was left (`pos` is that flat position), with its corner and width. Shown at every step of the
 * page, so it is a function of the position like everything else.
 */
export function thumbnailFor(host: Meta, counts: PageCounts, p: number): { pos: number; groupId: string; corner: ThumbCorner; size: number } | null {
  const st = stageAt(host, counts, p);
  if (st.kind !== "page") return null;
  const entry = entryPosition(host, counts, st.groupId);
  if (entry === null) return null;
  const out = outOf(host, stageAt(host, counts, entry - 1));
  if (out.effect !== "thumbnail") return null;
  return { pos: Math.max(0, entry - 1), groupId: st.groupId, corner: out.corner ?? DEFAULT_THUMB_CORNER, size: out.size ?? DEFAULT_THUMB_SIZE };
}

export const identity = (s: Stage) => (s.kind === "host" ? "host" : `page:${s.groupId}`);

/**
 * The change of stage between two positions, or null when both are on the same stage (then nothing fades). `effect` is how the stage
 * being left goes out when moving forward (fade, or shrinking into a thumbnail); going back is always a fade.
 */
export function transitionBetween(host: Meta, counts: PageCounts, a: number, b: number): { from: Stage; to: Stage; effect: TransitionOut["effect"]; duration?: number } | null {
  const from = stageAt(host, counts, a);
  const to = stageAt(host, counts, b);
  if (identity(from) === identity(to)) return null;
  // the page group that is being entered (going forward) or left (going back) carries the length
  const carrier = to.kind === "page" ? to : from.kind === "page" ? from : null;
  const page = carrier ? host.groups.find((g) => g.id === carrier.groupId)?.page : undefined;
  // going back is a fade, except that a fly is flown backwards: Back is the exact inverse of Next, and a fly was how the stage we return to was left
  const effect: TransitionOut["effect"] = b > a ? outOf(host, from).effect : outOf(host, to).effect === "fly" ? "fly" : "fade";
  return { from, to, effect, duration: page?.duration };
}

/** Seconds a page change takes (0 in Instant mode). */
export const fadeSeconds = (page: PageRef | undefined, instant: boolean): number => (instant ? 0 : page?.duration ?? 0.6);

/** Seconds a fly between pages takes when the page group sets none (the camera has further to go than a fade has to fade). */
export const DEFAULT_FLY_SECONDS = 1.2;
export const flySeconds = (page: PageRef | undefined, instant: boolean): number => (instant ? 0 : page?.duration ?? DEFAULT_FLY_SECONDS);

export type FlowProblem = { groupId: string; name: string; kind: "missing" | "nested" | "cycle" };

/**
 * Reasons a flow cannot play: a page that is not in the library, a page that is itself a flow (one level only),
 * or a page group pointing at the presentation it is in. `library` maps names to loaded metas (undefined when missing).
 */
export function flowProblems(host: Meta, hostName: string, library: ReadonlyMap<string, Meta | undefined>): FlowProblem[] {
  const find = (name: string) => {
    for (const [k, v] of library) if (sameName(k, name)) return v;
    return undefined;
  };
  const out: FlowProblem[] = [];
  for (const g of host.groups) {
    if (!g.page) continue;
    const name = g.page.name;
    if (sameName(name, hostName)) out.push({ groupId: g.id, name, kind: "cycle" });
    else {
      const m = find(name);
      if (!m) out.push({ groupId: g.id, name, kind: "missing" });
      else if (m.groups.some((x) => x.page)) out.push({ groupId: g.id, name, kind: "nested" });
    }
  }
  return out;
}

/** Page groups only get a schema-valid shape through this: no elements, no color change. */
export const newPageGroup = (id: string, name: string, pageName: string, color?: string): Meta["groups"][number] => ({
  id, name, notes: "", elements: [], ...(color ? { color } : {}), page: { name: pageName, effect: "fade" },
});

/** Adds a page group showing `pageName`, at position `at` (the end by default). Refuses an invalid name by returning the same object. */
export function insertPageGroup(meta: Meta, pageName: string, at: number = meta.groups.length, id = newId()): Meta {
  if (validateName(pageName) !== null) return meta;
  const i = Math.max(0, Math.min(meta.groups.length, Math.trunc(at)));
  const group = newPageGroup(id, pageName, pageName, nextColor(meta.groups));
  return { ...meta, groups: [...meta.groups.slice(0, i), group, ...meta.groups.slice(i)] };
}

/** Changes a page group's page, effect or duration (`duration: null` goes back to the default). Anything else returns the same object. */
export function updatePage(meta: Meta, groupId: string, patch: { name?: string; effect?: PageRef["effect"]; duration?: number | null; out?: TransitionOut | null }): Meta {
  const g = meta.groups.find((x) => x.id === groupId);
  if (!g?.page) return meta;
  if (patch.name !== undefined && validateName(patch.name) !== null) return meta;
  const page: PageRef = { ...g.page };
  if (patch.name !== undefined) page.name = patch.name;
  if (patch.effect !== undefined) page.effect = patch.effect;
  if (patch.duration === null) delete page.duration;
  else if (patch.duration !== undefined) page.duration = Math.max(MIN_PAGE_FADE, Math.min(MAX_PAGE_FADE, patch.duration));
  if (patch.out === null) delete page.out;
  else if (patch.out !== undefined) page.out = cleanOut(patch.out);
  return { ...meta, groups: meta.groups.map((x) => (x.id === groupId ? { ...x, page } : x)) };
}

/** A transition out with its size inside the limits and nothing set that the effect does not use. Fade with nothing else is the default and is kept as is. */
export function cleanOut(out: TransitionOut): TransitionOut {
  if (out.effect !== "thumbnail") return { effect: out.effect };
  const r: TransitionOut = { effect: "thumbnail" };
  if (out.corner) r.corner = out.corner;
  if (out.size !== undefined) r.size = Math.max(MIN_THUMB_SIZE, Math.min(MAX_THUMB_SIZE, out.size));
  return r;
}

/** Sets how the host goes out (null for the default, fade). */
export const setHostOut = (meta: Meta, out: TransitionOut | null): Meta => {
  const next = { ...meta };
  if (!out || (out.effect === "fade")) delete next.transitionOut;
  else next.transitionOut = cleanOut(out);
  return next;
};

/** A sentence for the status bar and the page editor. */
export const describeProblem = (p: FlowProblem): string =>
  p.kind === "missing" ? `The page "${p.name}" is not in the library.`
  : p.kind === "nested" ? `The page "${p.name}" is itself a flow; a page cannot contain page groups.`
  : `The page "${p.name}" is this presentation itself.`;

/** Where `p` is in the host's own list of groups: how many of them are reached (a page group counts once it is entered). For the sequence list. */
export function hostCursor(host: Meta, counts: PageCounts, p: number): number {
  const st = stageAt(host, counts, p);
  return st.kind === "host" ? st.step : host.groups.findIndex((g) => g.id === st.groupId) + 1;
}

/** The text to show as narration: the page group's own notes at the entry step of a page, otherwise the group the stage has reached. */
export function narrationGroup(host: Meta, pageMeta: Meta | undefined, st: Stage): Meta["groups"][number] | undefined {
  if (st.kind === "host") return host.groups[st.step - 1];
  return st.step === 0 ? host.groups.find((g) => g.id === st.groupId) : pageMeta?.groups[st.step - 1];
}

/** A key for a stage, equal for the same stage: `host`, or `page:<group id>`. */
