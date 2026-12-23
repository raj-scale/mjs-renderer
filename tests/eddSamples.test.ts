import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMeta } from "../src/model/presentation";

// The EDD teaching samples (Phase 47): each parses, groups every element of its diagram exactly once, and every page group points at a shipped sample.
const NAMES = ["request-traffic", "edd-big-picture-1", "edd-big-picture-2", "edd-big-picture-3", "edd-big-picture-3-labels", "edd-big-picture-3-judges", "edd-big-picture-3-release"];

function keysOf(mmd: string): string[] {
  const subs = new Set([...mmd.matchAll(/^\s*subgraph\s+([A-Za-z]\w*)/gm)].map((m) => m[1]!));
  const nodes = [...new Set([...mmd.matchAll(/\b([A-Za-z]\w*)(?=[[({])/g)].map((m) => m[1]!).filter((n) => !subs.has(n) && n !== "subgraph"))];
  const edges = new Set<string>();
  for (const line of mmd.split("\n")) {
    if (!/-->|-\.->/.test(line)) continue;
    const ids = line.split(/-->|-\.->/).map((seg) => /^\s*(?:\|[^|]*\|\s*)?([A-Za-z]\w*)/.exec(seg)?.[1]);
    for (let i = 1; i < ids.length; i++) if (ids[i - 1] && ids[i]) edges.add(`e:L_${ids[i - 1]}_${ids[i]}_0`);
  }
  return [...nodes.map((n) => `n:${n}`), ...[...subs].map((s) => `s:${s}`), ...edges].sort();
}

describe.each(NAMES)("sample %s", (name) => {
  const mmd = fs.readFileSync(`samples/${name}.mmd`, "utf8");
  const meta = parseMeta(fs.readFileSync(`samples/${name}.json`, "utf8"));
  it("groups every element exactly once", () => {
    const used = [...(meta.base ?? []), ...meta.groups.flatMap((g) => g.elements)].sort();
    expect(used).toEqual(keysOf(mmd));
  });
  it("has props whose images exist and that groups only reference once", () => {
    const ids = new Set((meta.props ?? []).map((p) => p.id));
    for (const p of meta.props ?? []) if (p.kind === "image") expect(fs.existsSync(`samples/${name}.assets/${p.asset}`), p.asset).toBe(true);
    const used = meta.groups.flatMap((g) => g.props ?? []);
    for (const id of used) expect(ids.has(id), id).toBe(true);
    expect(new Set(used).size).toBe(used.length);
  });
  it("has narration on every group, and page groups point at shipped samples", () => {
    for (const g of meta.groups) {
      expect(g.notes.length, g.name).toBeGreaterThan(10);
      if (g.page) expect(NAMES).toContain(g.page.name);
    }
  });
});

describe("request-traffic settings", () => {
  const meta = parseMeta(fs.readFileSync("samples/request-traffic.json", "utf8"));
  const keys = new Set(keysOf(fs.readFileSync("samples/request-traffic.mmd", "utf8")));
  it("parse, and every key names an element of the diagram", () => {
    expect(Object.keys(meta.traffic ?? {}).length).toBeGreaterThan(3);
    for (const k of Object.keys(meta.traffic!)) expect(keys.has(k), k).toBe(true);
  });
});
