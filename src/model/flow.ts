// Page groups (Phase 41, DESIGN.md section 28): a presentation's sequence may contain groups that show another
// presentation. Everything here is pure: what is on stage is a function of the flat position in the combined sequence.
import { MAX_PAGE_FADE, MIN_PAGE_FADE, nextColor, newId, sameName, validateName, type Meta, type PageRef } from "./presentation";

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

export const identity = (s: Stage) => (s.kind === "host" ? "host" : `page:${s.groupId}`);

/** The change of stage between two positions, or null when both are on the same stage (then nothing fades). */
export function transitionBetween(host: Meta, counts: PageCounts, a: number, b: number): { from: Stage; to: Stage; effect: PageRef["effect"]; duration?: number } | null {
  const from = stageAt(host, counts, a);
  const to = stageAt(host, counts, b);
  if (identity(from) === identity(to)) return null;
  // the page group that is being entered (going forward) or left (going back) carries the effect
  const carrier = to.kind === "page" ? to : from.kind === "page" ? from : null;
  const page = carrier ? host.groups.find((g) => g.id === carrier.groupId)?.page : undefined;
  return { from, to, effect: page?.effect ?? "fade", duration: page?.duration };
}

/** Seconds a page change takes (0 in Instant mode). */
export const fadeSeconds = (page: PageRef | undefined, instant: boolean): number => (instant ? 0 : page?.duration ?? 0.6);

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
export function updatePage(meta: Meta, groupId: string, patch: { name?: string; effect?: PageRef["effect"]; duration?: number | null }): Meta {
  const g = meta.groups.find((x) => x.id === groupId);
  if (!g?.page) return meta;
  if (patch.name !== undefined && validateName(patch.name) !== null) return meta;
  const page: PageRef = { ...g.page };
  if (patch.name !== undefined) page.name = patch.name;
  if (patch.effect !== undefined) page.effect = patch.effect;
  if (patch.duration === null) delete page.duration;
  else if (patch.duration !== undefined) page.duration = Math.max(MIN_PAGE_FADE, Math.min(MAX_PAGE_FADE, patch.duration));
  return { ...meta, groups: meta.groups.map((x) => (x.id === groupId ? { ...x, page } : x)) };
}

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
