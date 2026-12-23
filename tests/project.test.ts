import { describe, expect, it } from "vitest";
import { folderName, moveItem, nextNumber, parseFolder, parseIndex, parseSectionMd, reconcileOrder, serializeIndex, serializeSectionMd, slugOf, sortNumbered, titleOf, validateNumber, validateTitle } from "../src/model/project";

describe("folder names", () => {
  it("make a slug from a title", () => {
    expect(slugOf("  Revenue leakage  ")).toBe("Revenue-leakage");
    expect(slugOf("Q&A: what's next?")).toBe("QA-whats-next");
    expect(folderName(3, "Revenue Leakage")).toBe("03-Revenue-Leakage");
    expect(folderName(12, "x")).toBe("12-x");
  });
  it("parse only NN-Name", () => {
    expect(parseFolder("03-Revenue-Leakage")).toEqual({ folder: "03-Revenue-Leakage", nn: 3, slug: "Revenue-Leakage" });
    expect(parseFolder("3-Name")).toBeNull();
    expect(parseFolder("123-Name")).toBeNull();
    expect(parseFolder("03-")).toBeNull();
    expect(parseFolder("notes")).toBeNull();
    expect(titleOf("Revenue-Leakage")).toBe("Revenue Leakage");
  });
  it("validate titles", () => {
    expect(validateTitle("Intro")).toBeNull();
    expect(validateTitle("   ")).not.toBeNull();
    expect(validateTitle("???")).not.toBeNull();
    expect(validateTitle("x".repeat(61))).not.toBeNull();
  });
  it("sort by number and skip what is not part of the project", () => {
    expect(sortNumbered(["10-B", "notes", "02-A", ".git", "02-0"]).map((n) => n.folder)).toEqual(["02-0", "02-A", "10-B"]);
  });
});

describe("numbers", () => {
  it("count on from the highest", () => {
    expect(nextNumber([])).toBe(1);
    expect(nextNumber([1, 2, 5])).toBe(6);
    expect(nextNumber([99])).toBeNull();
  });
  it("reject one that is taken or not two digits", () => {
    const taken = [parseFolder("01-A")!, parseFolder("04-B")!];
    expect(validateNumber(2, taken)).toBeNull();
    expect(validateNumber(4, taken)).toContain("04-B");
    expect(validateNumber(100, taken)).not.toBeNull();
    expect(validateNumber(-1, taken)).not.toBeNull();
    expect(validateNumber(1.5, taken)).not.toBeNull();
    expect(validateNumber(Number.NaN, taken)).not.toBeNull();
  });
});

describe("section.md", () => {
  it("round-trips", () => {
    const m = { title: "Revenue leakage", description: "How money slips away", notes: "Talk to finance first.\n\nSecond paragraph.", tags: ["finance", "leakage risk"] };
    expect(parseSectionMd(serializeSectionMd(m), "x")).toEqual(m);
  });
  it("falls back to the folder's name and keeps text with no front matter", () => {
    expect(parseSectionMd("", "Revenue Leakage")).toEqual({ title: "Revenue Leakage", description: "", notes: "", tags: [] });
    expect(parseSectionMd("just notes", "T").notes).toBe("just notes");
  });
  it("keeps a title on one line", () => {
    expect(serializeSectionMd({ title: "a\nb", description: "", notes: "", tags: [] })).toContain("title: a b");
  });
});

describe("slide order", () => {
  it("reads the index or an empty list", () => {
    expect(parseIndex(serializeIndex(["a", "b"]))).toEqual(["a", "b"]);
    expect(parseIndex("not json")).toEqual([]);
    expect(parseIndex('{"formatVersion":2,"slides":["a"]}')).toEqual([]);
    expect(parseIndex(null)).toEqual([]);
  });
  it("keeps the listed order, drops what is gone and appends what is new", () => {
    expect(reconcileOrder(["c", "a", "gone"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
    expect(reconcileOrder(["A"], ["a"])).toEqual(["a"]); // spelled as on disk
    expect(reconcileOrder(["a", "a"], ["a"])).toEqual(["a"]);
    expect(reconcileOrder([], ["b", "a"])).toEqual(["a", "b"]);
  });
  it("moves one slide", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a"], 5, 0)).toEqual(["a"]);
  });
});

import { parseProjectYaml, serializeProjectYaml } from "../src/model/project";
describe("project.yaml", () => {
  it("round-trips title, description and multi-line notes", () => {
    const m = { title: 'Sales: "Q1"', description: "One line", notes: "line one\n\nline two", tags: ["sales", "q1 \"plan\""] };
    expect(parseProjectYaml(serializeProjectYaml(m), "x")).toEqual(m);
  });
  it("falls back to the folder name when the file is missing", () => {
    expect(parseProjectYaml(null, "My project")).toEqual({ title: "My project", description: "", notes: "", tags: [] });
  });
  it("reads plain and single-quoted values and ignores other keys", () => {
    expect(parseProjectYaml("title: Plain one\ndescription: 'it''s'\nowner: me\n", "x")).toEqual({ title: "Plain one", description: "it's", notes: "", tags: [] });
  });
});

import { normalizeTags, parseTagsInput, parseTagsValue, scoreEntry, searchEntries, serializeTags, type SearchEntry } from "../src/model/project";
describe("tags", () => {
  it("are trimmed, de-duplicated without regard to case, and capped", () => {
    expect(normalizeTags([" Sales ", "sales", "", "On  boarding"])).toEqual(["Sales", "On boarding"]);
    expect(parseTagsInput("a, b;c\nB")).toEqual(["a", "b", "c"]);
    expect(normalizeTags(Array.from({ length: 50 }, (_, i) => `t${i}`))).toHaveLength(30);
  });
  it("round-trip through a YAML flow list, quotes included", () => {
        // a comma inside a quoted tag is not supported: a tag is a word or a short phrase
    expect(parseTagsValue(serializeTags(["sales", 'say "hi"']))).toEqual(["sales", 'say "hi"']);
    expect(parseTagsValue("[x, y z]")).toEqual(["x", "y z"]);
    expect(parseTagsValue("x, y")).toEqual(["x", "y"]);
  });
});

describe("search", () => {
  const e = (o: Partial<SearchEntry>): SearchEntry => ({ level: "slide", title: "", description: "", tags: [], text: "", to: "/x", where: "w", ...o });
  const entries = [
    e({ title: "Checkout", tags: ["payments"], text: "the customer pays" }),
    e({ title: "Payments overview", description: "all about money" }),
    e({ title: "Delivery", text: "payments are not shown here" }),
    e({ title: "Other" }),
  ];
  it("needs every word and ranks tags above titles above the rest", () => {
    expect(searchEntries(entries, "payments").map((x) => x.title)).toEqual(["Checkout", "Payments overview", "Delivery"]);
    expect(searchEntries(entries, "payments customer").map((x) => x.title)).toEqual(["Checkout"]);
    expect(searchEntries(entries, "  ")).toEqual([]);
  });
  it("matches part of a tag, and ignores case", () => {
    expect(scoreEntry(e({ tags: ["Onboarding"] }), ["board"])).toBeGreaterThan(0);
    expect(scoreEntry(e({ title: "Hello" }), ["HELLO".toLowerCase()])).toBeGreaterThan(0);
  });
});
