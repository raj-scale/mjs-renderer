import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMeta } from "../src/model/presentation";

// The flow-tour samples (Phase 44): the host and its four pages parse, every page group points at a
// shipped sample, and every grouped element is declared by that sample's .mmd.
const PAGES = ["flow-tour-pages", "flow-tour-transitions", "flow-tour-map", "flow-tour-threejs"];
describe.each(["flow-tour", ...PAGES])("sample %s", (name) => {
  const mmd = fs.readFileSync(`samples/${name}.mmd`, "utf8");
  const meta = parseMeta(fs.readFileSync(`samples/${name}.json`, "utf8"));
  const nodes = new Set([...mmd.matchAll(/\b([A-Za-z]\w*)(?=[[({])/g)].map((m) => `n:${m[1]}`));
  const edges = new Set<string>();
  for (const line of mmd.split("\n")) {
    if (!line.includes("-->")) continue;
    const [l, r] = line.split("-->");
    const to = /^\s*(?:\|[^|]*\|)?\s*([A-Za-z]\w*)/.exec(r!)?.[1];
    const from = /([A-Za-z]\w*)/.exec(l!.trim())?.[1];
    if (from && to) edges.add(`e:L_${from}_${to}_0`);
  }
  it("groups every element exactly once and only real ones", () => {
    const all = [...nodes, ...edges].sort();
    const used = [...(meta.base ?? []), ...meta.groups.flatMap((g) => g.elements)].sort();
    expect(used).toEqual(all);
  });
  it("page groups point at shipped samples", () => {
    for (const g of meta.groups) if (g.page) expect(PAGES).toContain(g.page.name);
  });
});
