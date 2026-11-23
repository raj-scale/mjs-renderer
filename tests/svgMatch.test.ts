import { describe, expect, it } from "vitest";
import { matchUnits, type Fingerprint } from "../src/diagram/svg/match";

const fp = (key: string, cx: number, cy: number, text = "", over: Partial<Fingerprint> = {}): Fingerprint => ({ key, kind: "node", text, shapes: text ? "text" : "rect", cx, cy, w: 0.1, h: 0.05, ...over });

describe("matchUnits", () => {
  it("trusts a g: key that exists in both, even if the element moved far", () => {
    const r = matchUnits([fp("g:a", 0.1, 0.1)], [fp("g:a", 0.8, 0.8)]);
    expect(r.map.get("g:a")).toBe("g:a");
    expect(r.byKey).toBe(1);
  });

  it("a p: key is only an index: after an insert it follows the element by fingerprint, not by position in the list", () => {
    const old = [fp("p:1", 0.1, 0.1, "Client"), fp("p:2", 0.5, 0.1, "Server")];
    const next = [fp("p:1", 0.3, 0.5, "New box"), fp("p:2", 0.1, 0.1, "Client"), fp("p:3", 0.5, 0.1, "Server")];
    const r = matchUnits(old, next);
    expect(r.map.get("p:1")).toBe("p:2");
    expect(r.map.get("p:2")).toBe("p:3");
    expect(r.byFingerprint).toBe(2);
    expect(r.added).toEqual(["p:1"]);
    expect(r.lost).toEqual([]);
  });

  it("a moved element keeps its group when it moved a little, and is lost when it moved far", () => {
    const old = [fp("p:1", 0.2, 0.2), fp("p:2", 0.7, 0.7)];
    const next = [fp("p:5", 0.24, 0.22), fp("p:6", 0.1, 0.1)];
    const r = matchUnits(old, next);
    expect(r.map.get("p:1")).toBe("p:5");
    expect(r.lost).toEqual(["p:2"]);
    expect(r.added).toEqual(["p:6"]);
  });

  it("an edited label is lost (text differs) rather than guessed", () => {
    const r = matchUnits([fp("p:1", 0.2, 0.2, "Client")], [fp("p:7", 0.2, 0.2, "Customer")]);
    expect(r.lost).toEqual(["p:1"]);
    expect(r.added).toEqual(["p:7"]);
  });

  it("a deleted element is lost; kind and shapes must agree", () => {
    const old = [fp("p:1", 0.2, 0.2), fp("p:2", 0.5, 0.5, "", { kind: "edge", shapes: "path" })];
    const next = [fp("p:1", 0.2, 0.2)];
    const r = matchUnits(old, next);
    expect(r.lost).toEqual(["p:2"]);
    expect(matchUnits([fp("p:1", 0.2, 0.2)], [fp("p:9", 0.2, 0.2, "", { shapes: "circle" })]).lost).toEqual(["p:1"]);
  });

  it("two identical boxes pair with their nearest partner, and nothing is matched twice", () => {
    const old = [fp("p:1", 0.2, 0.2), fp("p:2", 0.6, 0.2)];
    const next = [fp("p:8", 0.62, 0.2), fp("p:9", 0.21, 0.2)];
    const r = matchUnits(old, next);
    expect(r.map.get("p:1")).toBe("p:9");
    expect(r.map.get("p:2")).toBe("p:8");
    expect(new Set(r.map.values()).size).toBe(2);
  });

  it("a p: key that exists but now names a different element is not matched by key", () => {
    const r = matchUnits([fp("p:3", 0.1, 0.1, "A")], [fp("p:3", 0.8, 0.8, "B")]);
    expect(r.byKey).toBe(0);
    expect(r.lost).toEqual(["p:3"]);
  });
});
