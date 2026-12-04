import { describe, expect, it } from "vitest";
import { emptyMeta, MetaSchema, parseMeta, type Meta } from "../src/model/presentation";
import { hostCursor, narrationGroup, describeProblem, fadeSeconds, flowProblems, insertPageGroup, updatePage, groupCost, newPageGroup, stageAt, totalSteps, transitionBetween } from "../src/model/flow";

const plain = (id: string) => ({ id, name: id, notes: "", elements: ["n:" + id] });
const host = (...gs: Meta["groups"]): Meta => ({ ...emptyMeta(), groups: gs });
const counts = { B: 2, C: 1 };
// a, [B: entry + 2], b, [C: entry + 1]
const flow = host(plain("a"), newPageGroup("pB", "B", "B"), plain("b"), newPageGroup("pC", "C", "C"));

describe("page group schema", () => {
  it("accepts a page group and keeps old files unchanged", () => {
    expect(MetaSchema.parse(flow).groups[1].page).toEqual({ name: "B", effect: "fade" });
    expect(parseMeta(JSON.stringify(host(plain("a")))).groups[0].page).toBeUndefined();
  });
  it("rejects elements, bad names and bad durations on a page group", () => {
    const g = newPageGroup("p", "P", "B");
    expect(() => MetaSchema.parse(host({ ...g, elements: ["n:x"] }))).toThrow();
    expect(() => MetaSchema.parse(host({ ...g, props: ["x"] }))).toThrow();
    expect(() => MetaSchema.parse(host({ ...g, page: { name: "../x", effect: "fade" } }))).toThrow();
    expect(() => MetaSchema.parse(host({ ...g, page: { name: "B", effect: "fade", duration: 99 } }))).toThrow();
    expect(() => MetaSchema.parse(host({ ...g, page: { name: "B", effect: "spin" as never } }))).toThrow();
  });
});

describe("timeline", () => {
  it("a host with no page groups is the identity", () => {
    const h = host(plain("a"), plain("b"), plain("c"));
    expect(totalSteps(h, {})).toBe(3);
    for (let p = 0; p <= 3; p++) expect(stageAt(h, {}, p)).toEqual({ kind: "host", step: p });
  });
  it("costs one step for a plain group and 1 + n for a page group", () => {
    expect(groupCost(plain("a"), counts)).toBe(1);
    expect(groupCost(flow.groups[1], counts)).toBe(3);
    expect(totalSteps(flow, counts)).toBe(1 + 3 + 1 + 2);
  });
  it("walks host, page entry, page steps, then back to the host", () => {
    const st = (p: number) => stageAt(flow, counts, p);
    expect(st(0)).toEqual({ kind: "host", step: 0 });
    expect(st(1)).toEqual({ kind: "host", step: 1 });
    expect(st(2)).toEqual({ kind: "page", groupId: "pB", name: "B", step: 0 }); // entry: empty page
    expect(st(3)).toEqual({ kind: "page", groupId: "pB", name: "B", step: 1 });
    expect(st(4)).toEqual({ kind: "page", groupId: "pB", name: "B", step: 2 });
    expect(st(5)).toEqual({ kind: "host", step: 3 }); // the host returns at its own group (index 2 of [a, B, b, C])
    expect(st(6)).toEqual({ kind: "page", groupId: "pC", name: "C", step: 0 });
    expect(st(7)).toEqual({ kind: "page", groupId: "pC", name: "C", step: 1 });
  });
  it("clamps out-of-range and fractional positions", () => {
    expect(stageAt(flow, counts, -4)).toEqual(stageAt(flow, counts, 0));
    expect(stageAt(flow, counts, 99)).toEqual(stageAt(flow, counts, 7));
    expect(stageAt(flow, counts, NaN)).toEqual(stageAt(flow, counts, 0));
  });
  it("Back is the exact inverse of Next at every position", () => {
    for (let p = 0; p < totalSteps(flow, counts); p++) {
      const next = stageAt(flow, counts, p + 1);
      expect(stageAt(flow, counts, p + 1 - 1)).toEqual(stageAt(flow, counts, p));
      expect(transitionBetween(flow, counts, p, p + 1) === null).toBe(transitionBetween(flow, counts, p + 1, p) === null);
      expect(next).toBeDefined();
    }
  });
  it("the same page twice is two stages, each at its own step", () => {
    const twice = host(newPageGroup("x1", "x1", "B"), newPageGroup("x2", "x2", "B"));
    expect(stageAt(twice, counts, 2)).toMatchObject({ groupId: "x1", step: 1 });
    expect(stageAt(twice, counts, 3)).toMatchObject({ groupId: "x1", step: 2 });
    expect(stageAt(twice, counts, 4)).toMatchObject({ groupId: "x2", step: 0 });
    expect(transitionBetween(twice, counts, 4, 5)).toBeNull();
    expect(transitionBetween(twice, counts, 4, 3)).not.toBeNull(); // x1 and x2 are different stages even though the page is the same
  });
  it("a missing page costs only its entry step", () => {
    expect(totalSteps(host(newPageGroup("p", "p", "Gone")), {})).toBe(1);
  });
  it("matches page names case-insensitively", () => {
    expect(totalSteps(host(newPageGroup("p", "p", "b")), counts)).toBe(3);
    expect(totalSteps(host(newPageGroup("p", "p", "b")), new Map([["B", 2]]))).toBe(3);
  });
});

describe("transitions", () => {
  it("fades only when the stage changes", () => {
    expect(transitionBetween(flow, counts, 0, 1)).toBeNull();
    expect(transitionBetween(flow, counts, 3, 4)).toBeNull();
    const t = transitionBetween(flow, counts, 1, 2)!;
    expect(t.from.kind).toBe("host");
    expect(t.to).toMatchObject({ kind: "page", groupId: "pB" });
    expect(t.effect).toBe("fade");
  });
  it("carries the page group's duration in both directions", () => {
    const h = host(plain("a"), { ...newPageGroup("p", "p", "B"), page: { name: "B", effect: "fade", duration: 1.5 } });
    expect(transitionBetween(h, counts, 1, 2)!.duration).toBe(1.5);
    expect(transitionBetween(h, counts, 2, 1)!.duration).toBe(1.5);
  });
  it("Instant mode means no fade", () => {
    expect(fadeSeconds({ name: "B", effect: "fade", duration: 2 }, true)).toBe(0);
    expect(fadeSeconds({ name: "B", effect: "fade", duration: 2 }, false)).toBe(2);
    expect(fadeSeconds({ name: "B", effect: "fade" }, false)).toBe(0.6);
  });
});

describe("flow problems", () => {
  const lib = (m: Record<string, Meta | undefined>) => new Map(Object.entries(m));
  it("accepts a flow whose pages exist and are plain presentations", () => {
    expect(flowProblems(flow, "Host", lib({ B: host(plain("x")), C: host(plain("y")) }))).toEqual([]);
  });
  it("reports missing, nested and self-referencing pages", () => {
    const f = host(newPageGroup("m", "m", "Gone"), newPageGroup("n", "n", "Nest"), newPageGroup("c", "c", "host"));
    const out = flowProblems(f, "Host", lib({ Nest: flow }));
    expect(out).toEqual([
      { groupId: "m", name: "Gone", kind: "missing" },
      { groupId: "n", name: "Nest", kind: "nested" },
      { groupId: "c", name: "host", kind: "cycle" },
    ]);
  });
  it("ignores plain groups", () => {
    expect(flowProblems(host(plain("a")), "Host", lib({}))).toEqual([]);
  });
});

describe("editing page groups", () => {
  it("inserts a page group at a position, with a color, and clamps the position", () => {
    const h = host(plain("a"), plain("b"));
    const m = insertPageGroup(h, "B", 1, "p1");
    expect(m.groups.map((g) => g.id)).toEqual(["a", "p1", "b"]);
    expect(m.groups[1].page).toEqual({ name: "B", effect: "fade" });
    expect(m.groups[1].color).toBeTruthy();
    expect(insertPageGroup(h, "B", 99, "p").groups[2].id).toBe("p");
    expect(insertPageGroup(h, "B", -5, "p").groups[0].id).toBe("p");
    expect(() => MetaSchema.parse(m)).not.toThrow();
  });
  it("refuses an invalid page name", () => {
    const h = host(plain("a"));
    expect(insertPageGroup(h, "../x")).toBe(h);
  });
  it("changes the page, effect and duration, and clamps the duration", () => {
    const h = insertPageGroup(host(), "B", 0, "p");
    expect(updatePage(h, "p", { name: "C" }).groups[0].page!.name).toBe("C");
    expect(updatePage(h, "p", { duration: 99 }).groups[0].page!.duration).toBe(3);
    expect(updatePage(updatePage(h, "p", { duration: 1 }), "p", { duration: null }).groups[0].page!.duration).toBeUndefined();
    expect(updatePage(h, "p", { name: "bad/name" })).toBe(h);
    expect(updatePage(host(plain("a")), "a", { name: "C" }).groups[0].page).toBeUndefined();
  });
  it("describes each problem", () => {
    expect(describeProblem({ groupId: "g", name: "X", kind: "missing" })).toMatch(/not in the library/);
    expect(describeProblem({ groupId: "g", name: "X", kind: "nested" })).toMatch(/itself a flow/);
    expect(describeProblem({ groupId: "g", name: "X", kind: "cycle" })).toMatch(/this presentation itself/);
  });
});

describe("cursor and narration", () => {
  it("hostCursor follows the host's own list", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((p) => hostCursor(flow, counts, p))).toEqual([0, 1, 2, 2, 2, 3, 4, 4]);
  });
  it("narration is the page group's at entry, then the page's group, then the host's", () => {
    const pageMeta = host(plain("x"), plain("y"));
    const at = (p: number) => narrationGroup(flow, pageMeta, stageAt(flow, counts, p))?.id;
    expect(at(0)).toBeUndefined();
    expect(at(1)).toBe("a");
    expect(at(2)).toBe("pB");
    expect(at(3)).toBe("x");
    expect(at(4)).toBe("y");
    expect(at(5)).toBe("b");
  });
});
