import { describe, expect, it } from "vitest";
import { checkNew, decide, loadKit, makeSuggestion, NewSuggestionSchema, planAccept, type NewSuggestion, type Suggestion } from "../src/model/kit";

const { kit, icons } = loadKit();
const now = new Date("2026-12-18T12:00:00Z");
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>';
const icon = (name: string): NewSuggestion => NewSuggestionSchema.parse({ type: "icon", name, svg: ICON, reason: "needed on the launch slide" });
const file = (s: NewSuggestion, over: Partial<Suggestion> = {}): Suggestion => ({ ...makeSuggestion(s, now), ...over }) as Suggestion;

describe("kit suggestions", () => {
  it("a new suggestion is pending with an id from its type and name", () => {
    const s = makeSuggestion(icon("rocket"), now);
    expect(s).toMatchObject({ id: "icon-rocket", status: "pending", createdAt: "2026-12-18T12:00:00.000Z" });
  });

  it("is refused when the kit has it, or it waits, was declined or was accepted", () => {
    expect(checkNew(icon("rocket"), kit, icons, [])).toBeNull();
    expect(checkNew(icon("globe"), kit, icons, [])).toMatch(/already has an icon/);
    expect(checkNew(icon("rocket"), kit, icons, [file(icon("rocket"))])).toMatch(/already waiting/);
    const declined = file(icon("rocket"), { status: "declined", note: "use the target icon" });
    expect(checkNew(icon("rocket"), kit, icons, [declined])).toMatch(/declined \("use the target icon"\). Do not suggest it again/);
    expect(checkNew({ type: "tone", name: "amber", color: "#ffffff", reason: "dup of amber" }, kit, icons, [])).toMatch(/already has a tone/);
    expect(checkNew({ type: "edge-type", name: "flow", color: "#ffffff", width: 2, reason: "dup of flow" }, kit, icons, [])).toMatch(/already has an edge type/);
  });

  it("an icon that is not plain shapes cannot be suggested or accepted", () => {
    const evil = NewSuggestionSchema.parse({ type: "icon", name: "evil", svg: '<svg viewBox="0 0 24 24"><script>x</script></svg>', reason: "a bad icon" });
    expect(checkNew(evil, kit, icons, [])).toMatch(/plain shapes/);
    expect(() => planAccept(makeSuggestion(evil, now), undefined)).toThrow(/not plain shapes/);
  });

  it("checks names, colours and widths", () => {
    expect(() => NewSuggestionSchema.parse({ type: "tone", name: "Bad Name", color: "#fff", reason: "r reason" })).toThrow();
    expect(() => NewSuggestionSchema.parse({ type: "edge-type", name: "thick", color: "#ffffff", width: 40, reason: "too wide" })).toThrow();
    expect(() => NewSuggestionSchema.parse({ type: "feature", name: "loop", description: "short", reason: "a reason" })).toThrow();
  });

  it("accepting writes the files: an icon file, or a patch on kit.json that keeps what is there", () => {
    const [w] = planAccept(makeSuggestion(icon("rocket"), now), undefined);
    expect(w.path).toBe("icons/rocket.svg");
    expect(w.content).toContain('<circle cx="12" cy="12" r="5"/>');

    const tone = makeSuggestion({ type: "tone", name: "teal", color: "#14b8a6", reason: "a fourth accent" }, now);
    const [t] = planAccept(tone, { colors: { accent: "#ff0000" } });
    const merged = loadKit(JSON.parse(t.content)).kit;
    expect(merged.tones.teal).toBe("#14b8a6");
    expect(merged.colors.accent).toBe("#ff0000"); // the project's earlier change is kept

    const edge = makeSuggestion({ type: "edge-type", name: "dotted", color: "#888888", width: 2, dash: [2, 6], reason: "for optional paths" }, now);
    expect(loadKit(JSON.parse(planAccept(edge, undefined)[0].content)).kit.edges.dotted).toEqual({ color: "#888888", width: 2, dash: [2, 6] });

    const feature = makeSuggestion({ type: "feature", name: "loop-layout", description: "A circular layout for feedback loops", reason: "the loop slide" }, now);
    expect(planAccept(feature, undefined)).toEqual([]);
  });

  it("a decision is recorded once", () => {
    const s = makeSuggestion(icon("rocket"), now);
    const d = decide(s, "declined", new Date("2026-12-19T00:00:00Z"), "use target");
    expect(d).toMatchObject({ status: "declined", note: "use target", decidedAt: "2026-12-19T00:00:00.000Z" });
    expect(() => decide(d, "accepted", now)).toThrow(/already declined/);
  });
});
