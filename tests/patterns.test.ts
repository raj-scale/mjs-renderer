import { describe, expect, it } from "vitest";
import { buildPattern, tryBuildPattern, type PatternSpec } from "../src/model/scene/patterns";

const base = (p: Record<string, unknown>) => p as unknown as PatternSpec;

describe("visual patterns", () => {
  it("builds a journey with a beat and an icon per step", () => {
    const r = buildPattern(base({ pattern: "journey", title: "Flow", steps: [
      { icon: "headset", label: "One", say: "a" }, { icon: "sparkle", label: "Two", say: "b" }, { icon: "flag", label: "Three", say: "c" }] }));
    expect(r.scene.beats).toHaveLength(3);
    expect(r.icons.map((i) => i.icon).sort()).toEqual(["flag", "headset", "sparkle"]);
  });
  it("counts numbers up in a template", () => {
    const r = buildPattern(base({ pattern: "bignumber", title: "N", items: [{ value: 20, suffix: "%", label: "reviewed", say: "x" }] }));
    expect(JSON.stringify(r.scene.beats)).toContain('"text":"{n}%"');
  });
  it("refuses text over the word budget, with the way out", () => {
    const e = tryBuildPattern(base({ pattern: "hero", title: "T", headline: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen", say: "s" }));
    expect("error" in e && e.error).toMatch(/at most 14.*narration/);
  });
  it("needs narration for every step, a known icon and a chat that fits", () => {
    expect("error" in tryBuildPattern(base({ pattern: "checklist", title: "T", items: [{ text: "a" }, { text: "b", say: "x" }] }))).toBe(true);
    expect("error" in tryBuildPattern(base({ pattern: "hero", title: "T", headline: "h", say: "s", icon: "nope" }))).toBe(true);
    const many = Array.from({ length: 8 }, () => ({ who: "bot", text: "word ".repeat(23).trim(), say: "x" }));
    expect("error" in tryBuildPattern(base({ pattern: "chat", title: "T", bubbles: many }))).toBe(true);
  });
});
