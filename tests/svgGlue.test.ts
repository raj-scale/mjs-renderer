import { describe, expect, it } from "vitest";
import { descendants, draftGroups, parents, readingOrder, suggestEndpoints, type Item } from "../src/diagram/svg/glue";

const box = (l: number, t: number, r: number, b: number) => ({ left: l, top: t, right: r, bottom: b });
const node = (key: string, l: number, t: number, r: number, b: number): Item => ({ key, kind: "node", text: false, box: box(l, t, r, b) });
const text = (key: string, l: number, t: number, r: number, b: number): Item => ({ key, kind: "node", text: true, box: box(l, t, r, b) });
const edge = (key: string, l: number, t: number, r: number, b: number): Item => ({ key, kind: "edge", text: false, box: box(l, t, r, b) });

const items: Item[] = [
  node("vpc", 0, 0, 500, 200),
  node("a", 20, 40, 120, 100), text("a-t", 30, 60, 100, 80),
  node("b", 300, 40, 400, 100), text("b-t", 310, 60, 390, 80),
  edge("ab", 121, 70, 299, 72),
  text("title", 0, 220, 200, 250),
];

describe("containment", () => {
  it("glues a label to the smallest shape that holds it, not the container", () => {
    const p = parents(items);
    expect(p.get("a-t")).toBe("a");
    expect(p.get("a")).toBe("vpc");
    expect(p.get("vpc")).toBeNull();
    expect(p.get("title")).toBeNull();
  });
  it("two boxes of the same size do not contain each other", () => {
    const p = parents([node("x", 0, 0, 10, 10), node("y", 0, 0, 10, 10)]);
    expect(p.get("x")).toBeNull();
    expect(p.get("y")).toBeNull();
  });
  it("lists descendants at every depth", () => {
    expect(descendants("vpc", parents(items)).sort()).toEqual(["a", "a-t", "ab", "b", "b-t"].sort());
  });
});

describe("reading order", () => {
  it("is rows top to bottom, left to right within a row, tolerating small offsets", () => {
    const o = readingOrder([node("c", 0, 100, 50, 150), node("b", 100, 4, 150, 54), node("a", 0, 0, 50, 50)]);
    expect(o.map((i) => i.key)).toEqual(["a", "b", "c"]);
  });
});

describe("arrow endpoints", () => {
  it("picks the two nearest shapes and excludes the container that encloses both", () => {
    expect(suggestEndpoints(items[5], items)).toEqual(["a", "b"]);
  });
});

describe("draft groups", () => {
  const labels = new Map([["a-t", "Client"], ["b-t", "Server"], ["vpc", "vpc"]]);
  it("makes one group per top-level shape holding its contents, named from its label", () => {
    const g = draftGroups(items.filter((i) => i.key !== "vpc"), labels);
    expect(g.map((x) => x.name)).toEqual(["Client", "Server", "Step 3"]);
    expect(g[0].elements.sort()).toEqual(["a", "a-t"]);
    expect(g[1].elements.sort()).toEqual(["ab", "b", "b-t"]); // the arrow joins its later endpoint
    expect(g[2].elements).toEqual(["title"]);
  });
  it("a container leads one group that holds everything inside it", () => {
    const g = draftGroups(items, labels);
    expect(g[0].elements.sort()).toEqual(["a", "a-t", "ab", "b", "b-t", "vpc"].sort());
  });
  it("ids like step-2 lead groups in number order, ahead of other shapes", () => {
    const it: Item[] = [node("g:step-2", 200, 0, 300, 50), node("g:step-1", 0, 0, 100, 50), node("g:other", 0, 200, 50, 250)];
    expect(draftGroups(it, new Map()).map((x) => x.elements[0])).toEqual(["g:step-1", "g:step-2", "g:other"]);
  });
  it("covers every item exactly once", () => {
    const g = draftGroups(items, labels).flatMap((x) => x.elements);
    expect([...g].sort()).toEqual(items.map((i) => i.key).sort());
  });
});
