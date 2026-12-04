import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMeta } from "../src/model/presentation";

// The two revenue-leakage samples: the JSON must parse, every image must exist, and every grouped
// element must be a node or an edge that the .mmd source really declares (edge keys are L_<from>_<to>_0).
describe.each(["revenue-leakage", "revenue-leakage-prevention-with-ai"])("sample %s", (name) => {
  const mmd = fs.readFileSync(`samples/${name}.mmd`, "utf8");
  const meta = parseMeta(fs.readFileSync(`samples/${name}.json`, "utf8"));
  const nodes = new Set([...mmd.matchAll(/\b([A-Za-z]\w*)(?=[\[\(\{])/g)].map((m) => m[1]));
  const edges = new Set<string>();
  for (const line of mmd.split("\n")) {
    if (!line.includes("-->")) continue;
    const [left, right] = line.split("-->");
    const first = /^\s*(?:\|[^|]*\|)?\s*([A-Za-z]\w*)/.exec(right!);
    const src = /([A-Za-z]\w*)/.exec(left!.trim())?.[1];
    if (src && first) edges.add(`L_${src}_${first[1]}_0`);
  }

  it("has valid groups and props", () => {
    expect(meta.groups.length).toBeGreaterThan(5);
    expect(meta.props!.length).toBeGreaterThan(3);
  });
  it("uses images that exist", () => {
    for (const p of meta.props!) if (p.kind === "image") expect(fs.existsSync(`samples/${name}.assets/${p.asset}`), p.asset).toBe(true);
  });
  it("groups only elements the diagram declares, each at most once", () => {
    const seen = new Set<string>();
    for (const g of meta.groups) for (const k of g.elements) {
      expect(seen.has(k), `${k} twice`).toBe(false);
      seen.add(k);
      if (k.startsWith("n:")) expect(nodes.has(k.slice(2)), k).toBe(true);
      else expect(edges.has(k.slice(2)), k).toBe(true);
    }
  });
  it("covers every node and every arrow", () => {
    const grouped = new Set(meta.groups.flatMap((g) => g.elements));
    for (const n of nodes) expect(grouped.has(`n:${n}`), n).toBe(true);
    for (const e of edges) expect(grouped.has(`e:${e}`), e).toBe(true);
  });
  it("owns each prop with a group", () => {
    const owned = new Set(meta.groups.flatMap((g) => g.props ?? []));
    for (const p of meta.props!) if (!(p.id.startsWith("logo") || p.id === "headline")) expect(owned.has(p.id), p.id).toBe(true);
  });
});
