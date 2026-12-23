import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, flattenExtends, loadTheme, mergeThemes, resolveComponent, resolveRefs, resolveType, ThemeError, type RawTheme } from "../src/model/style/theme";

const lime = (): RawTheme => JSON.parse(readFileSync("src/model/style/themes/modern-dark-lime.theme.json", "utf8"));

describe("theme loader", () => {
  it("loads the reference theme without warnings", () => {
    const { theme, warnings } = loadTheme(lime());
    expect(theme.meta.name).toBe("modern-dark-lime");
    expect(warnings).toEqual([]);
  });

  it("resolves references and keeps the type of a lone reference", () => {
    const { theme } = loadTheme(lime());
    const card = theme.components.card as Record<string, unknown>;
    expect(card.radius).toBe(28); // number stays a number
    expect(card.fill).toBe("#FFFFFF");
    expect(card.fillAlpha).toBe(0.05);
    expect((theme.tones.go as { color: string }).color).toBe("#B6FF3B");
  });

  it("leaves format placeholders alone and fails on a missing token", () => {
    const { theme } = loadTheme(lime());
    expect((theme.frame.screen as Record<string, Record<string, string>>).eyebrow.format).toBe("{n:02} — {text}");
    expect((theme.output.files as Record<string, string>).shot).toBe("{name} - Shot {n} - {title}.svg");
    expect(() => resolveRefs({ a: "{color.nope}" }, { color: {} }, "x")).toThrow(/\{color\.nope\}/);
    const bad = lime();
    (bad.frame as { background: { fill: string } }).background.fill = "{color.missing}";
    expect(() => loadTheme(bad)).toThrow(ThemeError);
    expect(() => loadTheme(bad)).toThrow(/frame\.background\.fill/);
  });

  it("resolves a reference inside a longer string", () => {
    expect(resolveRefs({ s: "1px solid {color.a}" }, { color: { a: "#fff" } })).toEqual({ s: "1px solid #fff" });
  });

  it("merges extends deeply, replacing arrays and scalars", () => {
    expect(mergeThemes({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3] }, d: 2 })).toEqual({ a: { b: 1, c: [3] }, d: 2 });
    const child: RawTheme = { meta: { name: "child", extends: "modern-dark-lime" }, tokens: { color: { accent: "#FF00AA" } } };
    const { theme } = loadTheme(child, (n) => (n === "modern-dark-lime" ? lime() : undefined));
    expect(theme.meta.name).toBe("child");
    expect((theme.tones.go as { color: string }).color).toBe("#FF00AA"); // the base's reference follows the override
    expect(theme.tokens.color.bg).toBe("#0A0B0F");
  });

  it("rejects extends cycles and unknown bases", () => {
    const a: RawTheme = { meta: { name: "a", extends: "b" } };
    const b: RawTheme = { meta: { name: "b", extends: "a" } };
    const lookup = (n: string) => (n === "a" ? a : n === "b" ? b : undefined);
    expect(() => flattenExtends(a, lookup)).toThrow(/cycle/);
    expect(() => flattenExtends({ meta: { name: "x", extends: "zzz" } }, () => undefined)).toThrow(/not found/);
  });

  it("names the failing path of a schema error", () => {
    const bad = lime();
    delete (bad as Record<string, unknown>).tones;
    expect(() => loadTheme(bad)).toThrow(/tones/);
    const worse = lime();
    (worse.tokens as { alpha: Record<string, unknown> }).alpha.dim = 4;
    expect(() => loadTheme(worse)).toThrow(/tokens\.alpha\.dim/);
  });

  it("warns, but does not fail, on low contrast", () => {
    const t = lime();
    (t.tokens as { color: Record<string, string> }).color.ink = "#15161A";
    const { warnings } = loadTheme(t);
    expect(warnings.map((w) => w.code)).toEqual(["CONTRAST"]);
    expect(warnings[0].message).toContain("ink");
  });

  it("computes contrast like WCAG", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#fff", "#fff")).toBeCloseTo(1, 5);
    expect(contrastRatio("url(#g)", "#fff")).toBeUndefined();
  });

  it("turns type tokens into pixels (tracking is em) and applies extends to components", () => {
    const { theme } = loadTheme(lime());
    const h = resolveType(theme, "headline");
    expect(h.trackingPx).toBeCloseTo(-4.95, 5);
    expect(h.family).toContain("Inter");
    expect(resolveType(theme, "question").lineHeightPx).toBe(50); // px unit
    expect(resolveType(theme, "node").lineHeightPx).toBeCloseTo(50.6, 5);
    expect(resolveType(theme, "zoneLabel", 0.8).trackingPx).toBeCloseTo(0.18 * 28 * 0.8, 5);
    expect(() => resolveType(theme, "nope")).toThrow(ThemeError);
    const q = resolveComponent(theme, "question");
    expect(q.w).toBe(400); // inherited from card
    expect(q.h).toBe(130); // own
    expect(q.minW).toBe(680);
    expect(q.extends).toBeUndefined();
  });
});
