import { describe, expect, it } from "vitest";
import { bundledThemeNames, loadBundledTheme } from "../src/model/style/themes";
import { resolveComponent, resolveType } from "../src/model/style/theme";

describe("bundled themes", () => {
  it("all load with no warnings", () => {
    expect(bundledThemeNames()).toEqual(["modern-dark-lime", "light-minimal", "brand-example", "polished-light", "dark-groups"]);
    for (const n of bundledThemeNames()) expect(loadBundledTheme(n).warnings, n).toEqual([]);
  });

  it("differ in colour, but not in geometry (theme swap, spec section 17.7)", () => {
    // polished-light changes the layout engine and spacing on purpose (Phase 56), so it is not held to the same-geometry rule
    const [a, ...rest] = bundledThemeNames().filter((n) => n !== "polished-light" && n !== "dark-groups").map((n) => loadBundledTheme(n).theme);
    const SIZE = /^(w|h|minW|maxW|padding|padX|padLeft|headerTop)$/;
    const sizes = (t: typeof a) =>
      Object.keys(t.components).map((c) => Object.fromEntries(Object.entries(resolveComponent(t, c)).filter(([k]) => SIZE.test(k))));
    const typeSizes = (t: typeof a) => Object.fromEntries(Object.keys(t.tokens.type).map((k) => [k, resolveType(t, k).size]));
    for (const b of rest) {
      expect(sizes(b)).toEqual(sizes(a));
      expect(typeSizes(b)).toEqual(typeSizes(a));
      expect(b.layout).toEqual(a.layout);
      expect(b.text).toEqual(a.text);
      expect(b.profiles).toEqual(a.profiles);
      expect(b.tokens.color.bg).not.toBe(a.tokens.color.bg);
      expect((b.tones.go as { color: string }).color).not.toBe((a.tones.go as { color: string }).color);
    }
  });

  it("rejects an unknown name", () => {
    expect(() => loadBundledTheme("nope")).toThrow(/Unknown theme/);
  });
});
