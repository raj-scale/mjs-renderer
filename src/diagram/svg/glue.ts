/**
 * Containment, reading order, arrow-endpoint suggestions and draft groups for SVG units. Pure over boxes (any one
 * coordinate space), so it is unit-tested without a browser. Nothing here decides reveal: the results are suggestions
 * the author accepts, and units themselves are never merged in the model.
 */
import type { Box } from "../geometry";

export interface Item {
  key: string;
  kind: "node" | "edge";
  /** All leaves are text. */
  text: boolean;
  box: Box;
}

export interface DraftGroup {
  name: string;
  elements: string[];
}

const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
const TOL = 2;
const contains = (outer: Box, inner: Box) =>
  outer.left - TOL <= inner.left && outer.top - TOL <= inner.top && outer.right + TOL >= inner.right && outer.bottom + TOL >= inner.bottom;

/** For each item, the smallest shape (not text, not an arrow) whose box contains it and is clearly bigger; null when there is none. */
export function parents(items: readonly Item[]): Map<string, string | null> {
  const shapes = items.filter((i) => !i.text && i.kind === "node");
  const out = new Map<string, string | null>();
  for (const it of items) {
    const a = area(it.box);
    let best: Item | null = null;
    for (const s of shapes) {
      if (s.key === it.key || !contains(s.box, it.box) || area(s.box) <= a * 1.05) continue;
      if (!best || area(s.box) < area(best.box)) best = s;
    }
    out.set(it.key, best?.key ?? null);
  }
  return out;
}

/** Every item inside `key` at any depth (its labels, nested shapes, arrows drawn within it). */
export function descendants(key: string, par: ReadonlyMap<string, string | null>): string[] {
  const kids = new Map<string, string[]>();
  for (const [k, p] of par) if (p) kids.set(p, [...(kids.get(p) ?? []), k]);
  const out: string[] = [];
  const walk = (k: string) => (kids.get(k) ?? []).forEach((c) => { out.push(c); walk(c); });
  walk(key);
  return out;
}

/** Top to bottom, then left to right; boxes whose tops differ by less than half the smaller height count as one row. */
export function readingOrder<T extends { box: Box }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const h = Math.min(a.box.bottom - a.box.top, b.box.bottom - b.box.top);
    return Math.abs(a.box.top - b.box.top) < h / 2 ? a.box.left - b.box.left : a.box.top - b.box.top;
  });
}

const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));

/**
 * The two shapes an arrow most likely joins: nearest to the arrow's box, ties broken by the smaller shape, containers
 * excluded (a shape that holds two or more other shapes encloses the endpoints rather than being one). Returned in
 * reading order. Fewer than two when the diagram has fewer candidates.
 */
export function suggestEndpoints(edge: Item, items: readonly Item[]): string[] {
  const shapes = items.filter((i) => !i.text && i.kind === "node" && i.key !== edge.key);
  const isContainer = (s: Item) => shapes.filter((o) => o.key !== s.key && contains(s.box, o.box) && area(s.box) > area(o.box) * 1.05).length >= 2;
  const near = shapes
    .filter((s) => !isContainer(s))
    .map((s) => ({ s, d: gap(s.box, edge.box) }))
    .sort((a, b) => a.d - b.d || area(a.s.box) - area(b.s.box))
    .slice(0, 2)
    .map((x) => x.s);
  return readingOrder(near).map((s) => s.key);
}

const STEP_ID = /^g:(?:step|group)[-_ ]?(\d+)$/i;

/**
 * Draft groups for the given (ungrouped) items. Items with ids like `step-2` or `group-3` lead their own group, in number
 * order; every other top-level shape leads one in reading order. A group holds its lead and everything inside it. An arrow
 * joins the group of the later of its two suggested endpoints, else it leads a group of its own.
 */
export function draftGroups(items: readonly Item[], labels: ReadonlyMap<string, string>): DraftGroup[] {
  const par = parents(items);
  const byKey = new Map(items.map((i) => [i.key, i]));
  const rootOf = (k: string): string => { let c = k; for (let p = par.get(c); p; p = par.get(c)) c = p; return c; };

  const stepLeads = items.filter((i) => STEP_ID.test(i.key)).sort((a, b) => Number(STEP_ID.exec(a.key)![1]) - Number(STEP_ID.exec(b.key)![1]));
  const leadOf = new Map<string, string>(); // item -> key of the lead that owns it
  const leads: Item[] = [];
  const claim = (lead: Item) => { leads.push(lead); leadOf.set(lead.key, lead.key); descendants(lead.key, par).forEach((d) => leadOf.set(d, lead.key)); };
  stepLeads.forEach(claim);
  readingOrder(items.filter((i) => !leadOf.has(i.key) && i.kind === "node" && !par.get(i.key) && !leadOf.has(rootOf(i.key)))).forEach(claim);

  const ownerOf = (k: string): string | undefined => leadOf.get(k) ?? leadOf.get(rootOf(k));
  const members = new Map<string, string[]>(leads.map((l) => [l.key, [l.key]]));
  for (const it of items) {
    if (leadOf.has(it.key)) { if (leadOf.get(it.key) !== it.key) members.get(leadOf.get(it.key)!)!.push(it.key); continue; }
    let owner = ownerOf(it.key);
    if (!owner && it.kind === "edge") {
      const ends = suggestEndpoints(it, items).map(ownerOf).filter((o): o is string => !!o);
      owner = ends[ends.length - 1];
    }
    if (!owner) { leads.push(it); leadOf.set(it.key, it.key); members.set(it.key, [it.key]); continue; }
    members.get(owner)!.push(it.key);
  }
  // Text that sits inside the lead is named first, then the lead's own label, then the lead's own name.
  return leads.map((l, i) => {
    const text = [l.key, ...(members.get(l.key) ?? [])].map((k) => byKey.get(k)).find((x) => x?.text);
    return { name: labels.get(text?.key ?? l.key) ?? `Step ${i + 1}`, elements: members.get(l.key)! };
  });
}
