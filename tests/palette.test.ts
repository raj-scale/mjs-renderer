import { describe, expect, it } from "vitest";
import { BUNDLED_PALETTES, DEFAULT_PALETTE, REQUIRED_ROLES, REQUIRED_TONES, colorsUsed, lookupPalette, paletteHexes, paletteToKit, parsePalette, resolveToken, resolveTokens } from "../src/model/palette";
import { DEFAULT_KIT, buildDiagram, loadKit } from "../src/model/kit";

const night = BUNDLED_PALETTES[DEFAULT_PALETTE]!;

describe("palette standard", () => {
  it("ships palettes that define every standard tone and role", () => {
    expect(Object.keys(BUNDLED_PALETTES)).toEqual(expect.arrayContaining(["night", "daylight"]));
    for (const p of Object.values(BUNDLED_PALETTES)) {
      for (const t of REQUIRED_TONES) expect(p.tones[t], `${p.id} tone ${t}`).toBeDefined();
      for (const r of REQUIRED_ROLES) expect(p.roles[r], `${p.id} role ${r}`).toBeDefined();
    }
  });

  it("rejects a palette that misses a tone, uses a bad colour or points a role at nothing", () => {
    const raw = JSON.parse(JSON.stringify(night));
    delete raw.tones.pink;
    expect(() => parsePalette(raw, "x")).toThrow(/pink/);
    const bad = JSON.parse(JSON.stringify(night));
    bad.text.ink = "red";
    expect(() => parsePalette(bad, "x")).toThrow(/#rrggbb/);
    const dangling = JSON.parse(JSON.stringify(night));
    dangling.roles.new.tone = "teal";
    expect(() => parsePalette(dangling, "x")).toThrow(/teal/);
  });

  it("resolves tokens, in specs at any depth, and names the tokens when one is wrong", () => {
    expect(resolveToken("$tone.indigo", night)).toBe("#7C8CFF");
    expect(resolveToken("$role.new", night)).toBe("#E8A33D");
    expect(resolveTokens({ props: [{ color: "$text.ink", shadow: { color: "$line.flow" }, text: "$5 only" }] }, night)).toEqual({ props: [{ color: "#F4F6FB", shadow: { color: "#5A6585" }, text: "$5 only" }] });
    expect(() => resolveToken("$tone.teal", night)).toThrow(/\$tone\.indigo/);
  });

  it("finds colours outside a palette", () => {
    const ok = paletteHexes(night);
    const used = colorsUsed({ props: [{ id: "a", kind: "text", color: "#f4f6fb" }, { id: "b", kind: "shape", fill: "#123456", shadow: { color: "#E8A33D" } }] });
    expect(used.filter((c) => !ok.has(c.hex)).map((c) => c.hex)).toEqual(["#123456"]);
  });

  it("is what the default kit is made from", () => {
    const k = paletteToKit(night);
    expect(DEFAULT_KIT.tones).toEqual(k.tones);
    expect(DEFAULT_KIT.colors).toEqual(k.colors);
    expect(DEFAULT_KIT.colors.accent).toBe("#E8A33D");
    expect(DEFAULT_KIT.edges.accent!.color).toBe("#FFB347");
  });

  it("recolours a diagram without changing its layout, and a role picks the colour and the accent", () => {
    const spec = { nodes: [{ id: "A", title: "New thing", icon: "bolt", role: "new", col: 0 }, { id: "B", title: "Back end", icon: "database", role: "service", col: 1 }], edges: [{ from: "A", to: "B" }], steps: [{ name: "All", nodes: ["A", "B"] }] };
    const dark = loadKit(undefined, {}, night), light = loadKit(undefined, {}, lookupPalette("daylight"));
    const a = buildDiagram(spec, dark.kit, dark.icons).svg, b = buildDiagram(spec, light.kit, light.icons).svg;
    expect(a).toContain("#E8A33D");
    expect(a).toContain("#35D39A");
    expect(b).toContain("#D97706");
    expect(b).not.toContain("#E8A33D");
    expect(a.replace(/#[0-9A-Fa-f]{6}/g, "#")).toBe(b.replace(/#[0-9A-Fa-f]{6}/g, "#"));
    expect(a).toMatch(/stroke="#E8A33D" stroke-width="2"/); // the `new` role carries the accent outline
    expect(() => buildDiagram({ ...spec, nodes: [{ ...spec.nodes[0], role: "wat" }, spec.nodes[1]] }, dark.kit, dark.icons)).toThrow(/Roles: new, people/);
  });

  it("lets a project palette be found by id", () => {
    const mine = parsePalette({ ...night, id: "mine", name: "Mine" });
    expect(lookupPalette("mine", { mine }).name).toBe("Mine");
    expect(() => lookupPalette("nope")).toThrow(/night, daylight/);
  });
});
