/**
 * Matches the units of an SVG presentation to the units of a replacement SVG, so groups survive a re-export. Pure over
 * fingerprints; nothing is stored, the old ones are recomputed from the old SVG still on disk.
 *
 * 1. A key that exists in both diagrams is a match. A `g:<id>` key is trusted. A `p:<path>` key is only an index, and an
 *    inserted or deleted element shifts every later one, so it is accepted only when the fingerprints agree too.
 * 2. Whatever is left is matched by fingerprint: same kind, same text and same shapes, then nearest by position and size.
 * 3. Anything still unmatched stays as it is: an old key with no partner becomes an orphan (the existing reconcile reports it
 *    and the author fixes it), a new key with no partner is simply ungrouped.
 */
export interface Fingerprint {
  key: string;
  kind: "node" | "edge";
  /** The unit's text, whitespace collapsed; empty when it has none. */
  text: string;
  /** The distinct leaf tags, sorted, e.g. "path,text". */
  shapes: string;
  /** Position and size as fractions of the diagram, so a re-export at another scale still lines up. */
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface MatchResult {
  /** Old key to new key, for every matched unit (equal keys included). */
  map: Map<string, string>;
  byKey: number;
  byFingerprint: number;
  /** Old keys with no partner: they will be orphans. */
  lost: string[];
  /** New keys with no partner: they will be ungrouped. */
  added: string[];
}

/** How far apart two units may be, as a fraction of the diagram (centre offset plus half the size change). */
export const MAX_DISTANCE = 0.12;

const distance = (a: Fingerprint, b: Fingerprint) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy)) + 0.5 * (Math.abs(a.w - b.w) + Math.abs(a.h - b.h));
const compatible = (a: Fingerprint, b: Fingerprint) => a.kind === b.kind && a.text === b.text && a.shapes === b.shapes;

export function matchUnits(old: readonly Fingerprint[], next: readonly Fingerprint[]): MatchResult {
  const map = new Map<string, string>();
  const taken = new Set<string>();
  const newByKey = new Map(next.map((f) => [f.key, f]));
  let byKey = 0;

  for (const o of old) {
    const n = newByKey.get(o.key);
    if (!n) continue;
    if (o.key.startsWith("g:") || (compatible(o, n) && distance(o, n) <= MAX_DISTANCE)) {
      map.set(o.key, n.key);
      taken.add(n.key);
      byKey++;
    }
  }

  const pairs: { o: Fingerprint; n: Fingerprint; d: number }[] = [];
  for (const o of old) {
    if (map.has(o.key)) continue;
    for (const n of next) {
      if (taken.has(n.key) || !compatible(o, n)) continue;
      const d = distance(o, n);
      if (d <= MAX_DISTANCE) pairs.push({ o, n, d });
    }
  }
  pairs.sort((a, b) => a.d - b.d);
  let byFingerprint = 0;
  for (const { o, n } of pairs) {
    if (map.has(o.key) || taken.has(n.key)) continue;
    map.set(o.key, n.key);
    taken.add(n.key);
    byFingerprint++;
  }

  return {
    map,
    byKey,
    byFingerprint,
    lost: old.filter((o) => !map.has(o.key)).map((o) => o.key),
    added: next.filter((n) => !taken.has(n.key)).map((n) => n.key),
  };
}
