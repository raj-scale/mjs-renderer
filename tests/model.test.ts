import { describe, expect, it } from "vitest";
import type { Meta } from "../src/model/presentation";
import { emptyMeta, createGroup, moveElementsToGroup, removeElementsFromGroup, deleteGroup, reorderGroups,
  validateName, sameName, parseMeta, updateGroup, validateUrl, nextColor, ensureColors, GROUP_PALETTE, addReference, updateReference, removeReference, setRevealMode } from "../src/model/presentation";
import { visibleKeys } from "../src/model/reveal";
import { reconcile, remapKey, remapKeys } from "../src/model/reconcile";
import { stripComments, groupHints } from "../src/diagram/stripComments";
import { sampleMeta } from "./helpers";
import { friendlyError } from "../src/diagram/errors";

describe("groups", () => {
  it("keeps an element in at most one group", () => {
    let m = createGroup(emptyMeta(), "one", ["n:A", "n:B"], "g1");
    m = createGroup(m, "two", ["n:B", "n:C"], "g2");
    expect(m.groups.map((g) => g.elements)).toEqual([["n:A"], ["n:B", "n:C"]]);
    m = moveElementsToGroup(m, "g1", ["n:C"]);
    expect(m.groups.map((g) => g.elements)).toEqual([["n:A", "n:C"], ["n:B"]]);
  });

  it("removes, deletes, edits, and reorders", () => {
    let m = createGroup(createGroup(emptyMeta(), "one", ["n:A"], "g1"), "two", ["n:B"], "g2");
    m = updateGroup(m, "g1", { name: "renamed", notes: "hi" });
    expect(m.groups[0]).toMatchObject({ name: "renamed", notes: "hi" });
    m = reorderGroups(m, 0, 1);
    expect(m.groups.map((g) => g.id)).toEqual(["g2", "g1"]);
    expect(reorderGroups(m, 0, 9)).toBe(m);
    m = removeElementsFromGroup(m, "g1", ["n:A"]);
    expect(m.groups[1].elements).toEqual([]);
    expect(deleteGroup(m, "g2").groups.map((g) => g.id)).toEqual(["g1"]);
  });
});

describe("reveal", () => {
  it("is cumulative per step", () => {
    const m = sampleMeta();
    expect(visibleKeys(m, 0).size).toBe(0);
    expect([...visibleKeys(m, 1)].sort()).toEqual(["e:L_A_B_0", "n:A", "n:B"]);
    expect(visibleKeys(m, 2).has("n:A")).toBe(true);
    expect(visibleKeys(m, 2).has("n:C")).toBe(true);
    expect(visibleKeys(m, 8).size).toBe(19);
    expect(visibleKeys(m, 99).size).toBe(19);
  });
});

describe("reconcile", () => {
  it("flags impacted groups and ungrouped elements, blocks playback, and supports remap", () => {
    const m = sampleMeta();
    const current = new Set(m.groups.flatMap((g) => g.elements));
    current.delete("n:H");
    current.add("n:H2");
    const r = reconcile(m, current);
    expect(r.impacted).toEqual([{ groupId: "6", missing: ["n:H"] }]);
    expect(r.ungrouped).toEqual(["n:H2"]);
    expect(r.playable).toBe(false);
    const fixed = remapKey(m, "n:H", "n:H2");
    expect(reconcile(fixed, current).playable).toBe(true);
    expect(fixed.groups[6].elements[0]).toBe("n:H2");
  });
  it("is not playable with no groups", () => {
    expect(reconcile(emptyMeta(), new Set()).playable).toBe(false);
  });
});

describe("names and metadata", () => {
  it("validates file names", () => {
    expect(validateName("checkout-flow v2")).toBeNull();
    for (const bad of ["", "a/b", "..", ".hidden", " lead", "trail.", "a\\b", "x".repeat(101)]) {
      expect(validateName(bad), bad).not.toBeNull();
    }
    expect(sameName("Flow", "flow")).toBe(true);
  });
  it("round trips meta and rejects unknown versions", () => {
    const m = sampleMeta();
    expect(parseMeta(JSON.stringify(m))).toEqual(m);
    expect(() => parseMeta(JSON.stringify({ ...m, formatVersion: 2 }))).toThrow();
    expect(() => parseMeta("{")).toThrow();
  });
});

describe("stripComments", () => {
  it("strips # annotations but keeps # in text, colors, and entities", () => {
    const src = [
      "flowchart TD",
      "    A([A: Start]) --> B[B: Receive request]     # group-1",
      '    C["issue #4"] --> D[ticket #7]   # group-2',
      "    style A fill:#f9f,stroke:#333",
      "    E[a #quot;b#quot;] --> F",
      "# full line",
    ].join("\n");
    expect(stripComments(src).split("\n")).toEqual([
      "flowchart TD",
      "    A([A: Start]) --> B[B: Receive request]",
      '    C["issue #4"] --> D[ticket #7]',
      "    style A fill:#f9f,stroke:#333",
      "    E[a #quot;b#quot;] --> F",
      "",
    ]);
  });
  it("collects group hints by first appearance", () => {
    const src = "flowchart TD\n A --> B  # group-1\n B --> C  # group-2\n C --> D  # group-1";
    const h = groupHints(src);
    expect([...h.keys()]).toEqual(["group-1", "group-2"]);
    expect(h.get("group-1")).toEqual([1, 3]);
  });
});

describe("references and settings", () => {
  it("accepts only absolute http(s) URLs", () => {
    expect(validateUrl("https://example.com/a?b=1")).toBeNull();
    expect(validateUrl("  http://localhost:3000 ")).toBeNull();
    for (const bad of ["", "example.com", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://x.org"]) {
      expect(validateUrl(bad), bad).not.toBeNull();
    }
  });

  it("adds, edits, and removes references; an empty label defaults to the host", () => {
    let m = addReference(emptyMeta(), "", "https://docs.example.com/page", "r1")!;
    expect(m.references).toEqual([{ id: "r1", label: "docs.example.com", url: "https://docs.example.com/page" }]);
    expect(addReference(m, "x", "javascript:alert(1)")).toBeNull();
    m = updateReference(m, "r1", { label: "Docs" });
    expect(m.references[0].label).toBe("Docs");
    expect(updateReference(m, "r1", { url: "javascript:alert(1)" })).toBe(m); // invalid edits are ignored
    m = updateReference(m, "r1", { url: " https://other.example.com " });
    expect(m.references[0].url).toBe("https://other.example.com");
    expect(removeReference(m, "r1").references).toEqual([]);
  });

  it("rejects a metadata file containing a non-http reference", () => {
    const bad = { ...emptyMeta(), references: [{ id: "r", label: "x", url: "javascript:alert(1)" }] };
    expect(() => parseMeta(JSON.stringify(bad))).toThrow();
  });

  it("stores the reveal mode default", () => {
    expect(setRevealMode(emptyMeta(), "instant").defaultRevealMode).toBe("instant");
  });
});

describe("friendlyError", () => {
  it("explains empty and unrecognised sources, and passes parse errors through", () => {
    expect(friendlyError("  \n", new Error("No diagram type detected matching given configuration for text: "))).toContain("diagram is empty");
    expect(friendlyError("hello", new Error("No diagram type detected matching given configuration for text: hello"))).toContain("starts with a line such as");
    expect(friendlyError("flowchart TD\n A -->", new Error("Parse error on line 2"))).toBe("Parse error on line 2");
  });
});

describe("group colors", () => {
  it("hands out distinct palette colors and cycles after the palette is used up", () => {
    let m = emptyMeta();
    for (let i = 0; i < 12; i++) m = createGroup(m, `g${i}`, [`n:${i}`], `id${i}`);
    expect(m.groups.slice(0, 10).map((g) => g.color)).toEqual(GROUP_PALETTE);
    expect(m.groups[10].color).toBe(GROUP_PALETTE[0]);
    expect(m.groups[11].color).toBe(GROUP_PALETTE[1]);
  });

  it("reuses a color freed by deleting a group, and never repeats one that is in use", () => {
    let m = emptyMeta();
    for (let i = 0; i < 3; i++) m = createGroup(m, `g${i}`, [`n:${i}`], `id${i}`);
    m = deleteGroup(m, "id1");
    expect(nextColor(m.groups)).toBe(GROUP_PALETTE[1]);
  });

  it("keeps each group's color when groups are reordered", () => {
    let m = emptyMeta();
    for (let i = 0; i < 3; i++) m = createGroup(m, `g${i}`, [`n:${i}`], `id${i}`);
    const before = Object.fromEntries(m.groups.map((g) => [g.id, g.color]));
    m = reorderGroups(m, 2, 0);
    expect(m.groups.map((g) => g.id)).toEqual(["id2", "id0", "id1"]);
    for (const g of m.groups) expect(g.color).toBe(before[g.id]);
  });

  it("fills in colors for files written before colors existed, keeping existing ones", () => {
    const old = sampleMeta(); // no colors
    expect(old.groups.every((g) => g.color === undefined)).toBe(true);
    const fixed = ensureColors(old);
    expect(fixed.groups.map((g) => g.color)).toEqual(GROUP_PALETTE.slice(0, 8));
    expect(ensureColors(fixed)).toBe(fixed);

    const mixed = { ...old, groups: old.groups.map((g, i) => (i === 0 ? { ...g, color: "#dc2626" } : g)) };
    const filled = ensureColors(mixed);
    expect(filled.groups[0].color).toBe("#dc2626");
    expect(new Set(filled.groups.map((g) => g.color)).size).toBe(8);
  });

  it("accepts files without colors and rejects malformed ones", () => {
    expect(() => parseMeta(JSON.stringify(sampleMeta()))).not.toThrow();
    const bad = { ...sampleMeta(), groups: [{ ...sampleMeta().groups[0], color: "red; background:url(x)" }] };
    expect(() => parseMeta(JSON.stringify(bad))).toThrow();
  });
});

describe("saved zoom", () => {
  it("is optional, and must be between 25% and 400%", () => {
    const meta = emptyMeta();
    expect(() => parseMeta(JSON.stringify(meta))).not.toThrow(); // files without it still load
    for (const ok of [0.25, 1, 1.563, 4]) expect(parseMeta(JSON.stringify({ ...meta, zoom: ok })).zoom).toBe(ok);
    for (const bad of [0, 0.2, 4.1, 99, -1, "1.5", null]) expect(() => parseMeta(JSON.stringify({ ...meta, zoom: bad })), String(bad)).toThrow();
  });
  it("is rounded to a thousandth and kept in range when stored", async () => {
    const { roundZoom, setSavedZoom } = await import("../src/model/presentation");
    expect(roundZoom(1.56251)).toBe(1.563);
    expect(roundZoom(0.01)).toBe(0.25);
    expect(roundZoom(50)).toBe(4);
    expect(roundZoom(NaN)).toBe(1);
    expect(setSavedZoom(emptyMeta(), 1.25).zoom).toBe(1.25);
    expect("zoom" in setSavedZoom({ ...emptyMeta(), zoom: 2 }, undefined)).toBe(false); // clearing removes the key
  });
  it("survives every kind of edit to the groups", () => {
    let m: Meta = { ...emptyMeta(), zoom: 1.5 };
    m = createGroup(m, "g", ["n:A"], "a");
    m = updateGroup(m, "a", { label: "x", notes: "n", name: "q" });
    m = reorderGroups(createGroup(m, "h", ["n:B"], "b"), 0, 1);
    expect(m.zoom).toBe(1.5);
    expect(deleteGroup(m, "a").zoom).toBe(1.5);
  });
});

describe("saved positions", () => {
  it("sets, rounds and clears", async () => {
    const { setSavedPositions, MetaSchema } = await import("../src/model/presentation");
    const m = setSavedPositions(emptyMeta(), { layout: "written", offsets: { "n:A": { dx: 10.04, dy: -3.26 } } });
    expect(m.positions).toEqual({ layout: "written", offsets: { "n:A": { dx: 10, dy: -3.3 } } });
    expect(MetaSchema.safeParse(m).success).toBe(true);
    expect("positions" in setSavedPositions(m, undefined)).toBe(false);
    expect("positions" in setSavedPositions(m, { layout: "written", offsets: {} })).toBe(false);
  });
  it("rejects absurd offsets", async () => {
    const { setSavedPositions, MetaSchema } = await import("../src/model/presentation");
    const bad = { ...setSavedPositions(emptyMeta(), { layout: "vertical", offsets: { "n:A": { dx: 1e9, dy: 0 } } }) };
    expect(MetaSchema.safeParse(bad).success).toBe(false);
  });
});

describe("always-visible base", () => {
  const m = () => createGroup(createGroup(emptyMeta(), "one", ["a", "b"], "g1"), "two", ["c"], "g2");

  it("shows base elements from step 0 and keeps them in every step", async () => {
    const { addToBase } = await import("../src/model/presentation");
    const { visibleKeys } = await import("../src/model/reveal");
    const meta = addToBase(m(), ["t"]);
    expect([...visibleKeys(meta, 0)]).toEqual(["t"]);
    expect([...visibleKeys(meta, 1)].sort()).toEqual(["a", "b", "t"]);
  });

  it("takes an element out of its group when it joins the base, and out of the base when it joins a group", async () => {
    const { addToBase, moveElementsToGroup, removeFromBase } = await import("../src/model/presentation");
    const meta = addToBase(m(), ["a"]);
    expect(meta.groups[0].elements).toEqual(["b"]);
    expect(meta.base).toEqual(["a"]);
    const back = moveElementsToGroup(meta, "g2", ["a"]);
    expect(back.base).toBeUndefined(); // an empty base is not stored
    expect(back.groups[1].elements).toEqual(["c", "a"]);
    expect(removeFromBase(meta, ["a"]).base).toBeUndefined();
  });

  it("does not count base elements as ungrouped, and reports ones that vanished", async () => {
    const { addToBase } = await import("../src/model/presentation");
    const { reconcile, BASE_ID } = await import("../src/model/reconcile");
    const meta = addToBase(m(), ["t"]);
    expect(reconcile(meta, new Set(["a", "b", "c", "t"]))).toMatchObject({ ungrouped: [], playable: true });
    const r = reconcile(meta, new Set(["a", "b", "c"]));
    expect(r.impacted).toEqual([{ groupId: BASE_ID, missing: ["t"] }]);
    expect(r.playable).toBe(false);
  });

  it("is not written when empty", () => {
    expect(JSON.stringify(emptyMeta())).not.toContain("base");
  });
});

describe("remapKeys (Replace diagram)", () => {
  it("renames elements in groups and in the base, and leaves keys with no partner so they become orphans", async () => {
    const { emptySvgMeta, addToBase } = await import("../src/model/presentation");
    let m = emptySvgMeta();
    m = createGroup(m, "One", ["p:1", "p:2"], "g1");
    m = createGroup(m, "Two", ["p:3"], "g2");
    m = addToBase(m, ["p:9"]);
    const r = remapKeys(m, new Map([["p:1", "p:5"], ["p:9", "p:8"], ["p:3", "p:6"]]));
    expect(r.groups[0].elements).toEqual(["p:5", "p:2"]);
    expect(r.groups[1].elements).toEqual(["p:6"]);
    expect(r.base).toEqual(["p:8"]);
    expect(reconcile(r, new Set(["p:5", "p:6", "p:8"])).impacted.map((i) => [i.groupId, i.missing])).toEqual([["g1", ["p:2"]]]);
  });
});

describe("Group 0 (always visible) on a Mermaid presentation", () => {
  it("shows at every step, is in no numbered group, and never blocks playback", async () => {
    const { addToBase, createGroup: mk } = await import("../src/model/presentation");
    let m = mk(emptyMeta(), "one", ["n:B"], "g1");
    m = addToBase(m, ["n:A"]);
    expect([...visibleKeys(m, 0)]).toEqual(["n:A"]);
    expect([...visibleKeys(m, 1)].sort()).toEqual(["n:A", "n:B"]);
    expect(reconcile(m, new Set(["n:A", "n:B"])).playable).toBe(true);
    m = mk(m, "two", ["n:A"], "g2"); // joining a numbered group takes it out of Group 0
    expect(m.base).toBeUndefined();
  });
});

describe("Group 0 switched off", () => {
  it("visibleKeys drops the base when hideBase is set, and keeps the groups", () => {
    const m = { ...createGroup(emptyMeta(), "one", ["n:B"], "g1"), base: ["n:A"] };
    expect([...visibleKeys(m, 1, true)]).toEqual(["n:B"]);
    expect([...visibleKeys(m, 0, true)]).toEqual([]);
    expect([...visibleKeys(m, 1)].sort()).toEqual(["n:A", "n:B"]);
  });
});
