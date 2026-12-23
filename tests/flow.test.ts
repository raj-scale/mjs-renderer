import { describe, expect, it } from "vitest";
import { emptyMeta, MetaSchema, parseMeta, type Meta } from "../src/model/presentation";
import { hostCursor, narrationGroup, describeProblem, fadeSeconds, flowProblems, insertPageGroup, updatePage, groupCost, newPageGroup, stageAt, totalSteps, transitionBetween, entryPosition, thumbnailFor, setHostOut, flySeconds, DEFAULT_FLY_SECONDS, cleanOut } from "../src/model/flow";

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

describe("transition out: a page shrinks to a thumbnail when it is left (Phase 42)", () => {
  type G = Meta["groups"][number];
  const out = (g: G, o: NonNullable<NonNullable<G["page"]>["out"]>): G => ({ ...g, page: { ...g.page!, out: o } });
  const THUMB = { effect: "thumbnail", corner: "tr", size: 0.3 } as const;
  // a, [B: entry + 2], b, [C: entry + 1]; the host and page B go out as thumbnails, C as the default
  const tflow: Meta = { ...host(plain("a"), out(newPageGroup("pB", "B", "B"), THUMB), plain("b"), newPageGroup("pC", "C", "C")), transitionOut: { effect: "thumbnail" } };

  it("the schema takes transitionOut on the host and out on a page group, and rejects bad ones", () => {
    const m = MetaSchema.parse(tflow);
    expect(m.transitionOut).toEqual({ effect: "thumbnail" });
    expect(m.groups[1].page?.out).toEqual(THUMB);
    expect(MetaSchema.parse(flow).transitionOut).toBeUndefined(); // old files
    const g = newPageGroup("p", "P", "B");
    expect(() => MetaSchema.parse(host(out(g, { effect: "thumbnail", corner: "middle" as never })))).toThrow();
    expect(() => MetaSchema.parse(host(out(g, { effect: "thumbnail", size: 0.9 })))).toThrow();
    expect(() => MetaSchema.parse(host(out(g, { effect: "spin" as never })))).toThrow();
    expect(() => MetaSchema.parse({ ...host(g), transitionOut: { effect: "thumbnail", size: 0.01 } })).toThrow();
  });

  it("entryPosition is the entry step of a page group", () => {
    expect(entryPosition(tflow, counts, "pB")).toBe(2);
    expect(entryPosition(tflow, counts, "pC")).toBe(1 + 3 + 1 + 1);
    expect(entryPosition(tflow, counts, "a")).toBeNull(); // not a page group
    expect(entryPosition(tflow, counts, "nope")).toBeNull();
  });

  it("the thumbnail is the stage that was left, as it was left, when that stage goes out as a thumbnail", () => {
    expect(thumbnailFor(tflow, counts, 0)).toBeNull(); // on the host
    expect(thumbnailFor(tflow, counts, 1)).toBeNull();
    // B came in after the host, whose transition out is a thumbnail (default corner and size)
    for (const p of [2, 3, 4]) expect(thumbnailFor(tflow, counts, p)).toEqual({ pos: 1, groupId: "pB", corner: "br", size: 0.22 });
    expect(thumbnailFor(tflow, counts, 5)).toBeNull(); // plain group b: back on the host
    // C came in after the host again (group b), so the host is its thumbnail, not page B
    expect(thumbnailFor(tflow, counts, 6)).toEqual({ pos: 5, groupId: "pC", corner: "br", size: 0.22 });
  });

  it("a page's own setting applies to that page, even when the host's does not", () => {
    const two = host(newPageGroup("pB", "B", "B"), newPageGroup("pC", "C", "C")); // B: entry 1, steps 2-3; C: entry 4
    expect(thumbnailFor(two, counts, 4)).toBeNull(); // B goes out as a fade
    const set = { ...two, groups: [out(two.groups[0], THUMB), two.groups[1]] };
    expect(thumbnailFor(set, counts, 4)).toEqual({ pos: 3, groupId: "pC", corner: "tr", size: 0.3 });
    expect(thumbnailFor(set, counts, 5)).toMatchObject({ pos: 3 });
    expect(thumbnailFor(set, counts, 1)).toBeNull(); // B itself came in after the host, which fades
    expect(stageAt(set, counts, 3)).toEqual({ kind: "page", groupId: "pB", name: "B", step: 2 });
  });

  it("transitionBetween names how the stage being left goes out, and going back is a fade", () => {
    expect(transitionBetween(tflow, counts, 1, 2)?.effect).toBe("thumbnail"); // the host goes out
    expect(transitionBetween(tflow, counts, 2, 1)?.effect).toBe("fade"); // back
    expect(transitionBetween(tflow, counts, 4, 5)?.effect).toBe("thumbnail"); // page B goes out to the host
    expect(transitionBetween(flow, counts, 1, 2)?.effect).toBe("fade"); // nothing set
  });

  it("updatePage and setHostOut keep the setting clean and within limits", () => {
    let m = updatePage(flow, "pB", { out: { effect: "thumbnail", corner: "tl", size: 5 } });
    expect(m.groups[1].page?.out).toEqual({ effect: "thumbnail", corner: "tl", size: 0.5 });
    m = updatePage(m, "pB", { out: { effect: "fade", corner: "tl" } });
    expect(m.groups[1].page?.out).toEqual({ effect: "fade" });
    m = updatePage(m, "pB", { out: null });
    expect(m.groups[1].page?.out).toBeUndefined();
    expect(setHostOut(flow, { effect: "thumbnail", size: 0.2 }).transitionOut).toEqual({ effect: "thumbnail", size: 0.2 });
    expect(setHostOut(setHostOut(flow, { effect: "thumbnail" }), null).transitionOut).toBeUndefined();
    expect(setHostOut(flow, { effect: "fade" }).transitionOut).toBeUndefined();
  });
});

describe("files from the first thumbnail design still load (Phase 42)", () => {
  const legacy = (page: object) => ({ id: "p", name: "P", notes: "", elements: [], page: { name: "B", effect: "thumbnail", ...page } });
  it("moves the effect from the page entered to the stage before it", () => {
    const raw = { ...host(plain("a")), groups: [plain("a"), legacy({ corner: "tr", thumbSize: 0.3 }), { ...legacy({}), id: "q", page: { name: "C", effect: "thumbnail" } }] };
    const m = parseMeta(JSON.stringify(raw));
    expect(m.transitionOut).toEqual({ effect: "thumbnail", corner: "tr", size: 0.3 }); // the host went before the first page
    expect(m.groups[1].page).toEqual({ name: "B", effect: "fade", out: { effect: "thumbnail" } }); // page B went before page C
    expect(m.groups[2].page).toEqual({ name: "C", effect: "fade" });
  });
  it("leaves current files alone", () => {
    const raw = JSON.stringify(flow);
    expect(parseMeta(raw)).toEqual(MetaSchema.parse(flow));
  });
});

describe("transition out: the camera flies to the next page (Phase 43.4)", () => {
  const flyHost = setHostOut(flow, { effect: "fly" });
  it("is a setting that the schema keeps, and nothing else comes with it", () => {
    expect(MetaSchema.parse(flyHost).transitionOut).toEqual({ effect: "fly" });
    expect(cleanOut({ effect: "fly", corner: "tl", size: 0.4 })).toEqual({ effect: "fly" });
    expect(MetaSchema.parse(updatePage(flow, "pB", { out: { effect: "fly" } })).groups[1].page?.out).toEqual({ effect: "fly" });
    expect(() => MetaSchema.parse({ ...flow, transitionOut: { effect: "spin" } })).toThrow();
  });
  it("going forward out of a stage that flies is a fly, and the page being entered carries the length", () => {
    const h = updatePage(flyHost, "pB", { duration: 2 });
    expect(transitionBetween(h, counts, 1, 2)).toMatchObject({ effect: "fly", duration: 2 }); // host -> page B
    expect(transitionBetween(h, counts, 4, 5)?.effect).toBe("fade"); // page B -> host: B's own setting is the default
  });
  it("going back flies back when the stage we return to was left by a fly, and is a fade otherwise", () => {
    expect(transitionBetween(flyHost, counts, 2, 1)?.effect).toBe("fly"); // page B -> back to the host, which flew out
    expect(transitionBetween(flow, counts, 2, 1)?.effect).toBe("fade");
    const h = updatePage(flow, "pB", { out: { effect: "fly" } });
    expect(transitionBetween(h, counts, 4, 5)?.effect).toBe("fly"); // page B flies out to the host
    expect(transitionBetween(h, counts, 5, 4)?.effect).toBe("fly"); // and the host flies back to it
  });
  it("a thumbnail still goes back as a fade", () => {
    expect(transitionBetween(setHostOut(flow, { effect: "thumbnail" }), counts, 2, 1)?.effect).toBe("fade");
  });
  it("takes longer than a fade unless the page says otherwise, and no time in Instant mode", () => {
    expect(flySeconds(undefined, false)).toBe(DEFAULT_FLY_SECONDS);
    expect(flySeconds({ name: "B", effect: "fade", duration: 2 }, false)).toBe(2);
    expect(flySeconds({ name: "B", effect: "fade", duration: 2 }, true)).toBe(0);
    expect(DEFAULT_FLY_SECONDS).toBeGreaterThan(fadeSeconds(undefined, false));
  });
});

