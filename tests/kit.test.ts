import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDiagram, buildKitSlide, DEFAULT_DIAGRAM_TEMPLATES, DEFAULT_ICONS, DEFAULT_KIT, loadKit, mergeKit, parseIconSvg } from "../src/model/kit";
import { isPinned } from "../src/model/effects";
import { sanitizeSvg } from "../src/diagram/svg/sanitize";
import { buildUnits } from "../src/diagram/svg/units";
import { MetaSchema, emptySvgMeta } from "../src/model/presentation";

const example = JSON.parse(fs.readFileSync("skills/diagram-kit/examples/data-pipeline.json", "utf8"));
const { kit, icons } = loadKit();
const build = (spec: unknown = example) => buildDiagram(spec, kit, icons);
const parse = (s: string) => new DOMParser().parseFromString(s, "image/svg+xml").documentElement;

describe("diagram kit: building", () => {
  const out = build();

  it("makes a group per node and per edge, and a step per spec step", () => {
    expect(out.groups.map((g) => g.name)).toEqual(example.steps.map((s: { name: string }) => s.name));
    const all = out.groups.flatMap((g) => g.elements);
    expect(all.filter((k) => k.startsWith("g:n-"))).toHaveLength(example.nodes.length);
    expect(all.filter((k) => k.startsWith("g:e-"))).toHaveLength(example.edges.length);
    expect(all).toContain("g:l-S-HP"); // the label of the feedback edge
    expect(new Set(all).size).toBe(all.length); // an element is in one step only
  });

  it("puts an edge in the step of the later of its two nodes", () => {
    const step = (key: string) => out.groups.findIndex((g) => g.elements.includes(key));
    expect(step("g:e-W-S")).toBe(1); // the sources arrive in step 1, the store in step 2
    expect(step("g:e-DA-HP")).toBe(4);
    expect(step("g:e-S-HP")).toBe(4); // the feedback loop
  });

  it("draws only the flow: no title, background, glow or full-canvas shape", () => {
    const doc = parse(out.svg);
    expect(doc.querySelector("text")).not.toBeNull();
    expect(out.svg).not.toContain(example.title);
    expect(doc.querySelector("#background, #header, #title, radialGradient, linearGradient")).toBeNull();
    expect(doc.querySelectorAll(":scope > rect")).toHaveLength(0);
    expect(out.title).toBe(example.title); // the headline is handed back for the slide's title prop
  });

  it("is placed in a template: the template's page, its title as an always-visible prop (first), the flow in its diagram region", () => {
    for (const [folder, bg, ink] of [["diagram-dark", "#0b1020", "#ffffff"], ["diagram-light", "#ffffff", "#111111"]] as const) {
      const t = DEFAULT_DIAGRAM_TEMPLATES[folder]!;
      const slide = buildKitSlide(out, t, "My <title>");
      const { svg } = sanitizeSvg(slide.svg);
      const doc = parse(svg);
      const { units, fixed } = buildUnits(doc);
      const keys = new Set(units.map((u) => u.key));
      for (const k of out.groups.flatMap((g) => g.elements)) expect(keys, k).toContain(k);
      expect(fixed).toHaveLength(1); // only the template's page is background
      expect(fixed[0]!.getAttribute("fill")).toBe(bg);
      expect(slide.props[0]).toMatchObject({ id: "title", kind: "text", text: "My <title>", color: ink, pin: { corner: "tl" } }); // white on dark, black on light, pinned to the window's corner: Group 0 text
      expect(isPinned(slide.props[0]!)).toBe(true);
      expect(slide.svg).not.toContain("My <title>"); // the title is a prop, not part of the SVG
      const meta = MetaSchema.parse({ ...emptySvgMeta(), groups: slide.groups, props: slide.props });
      expect(meta.groups.every((g) => !g.props?.length)).toBe(true); // no step owns the title
      // the flow lies inside the diagram region
      const g = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)/.exec(slide.svg)!;
      const [x, y, k] = [Number(g[1]), Number(g[2]), Number(g[3])], r = t.diagram!;
      expect(x).toBeGreaterThanOrEqual(r.x - 0.5);
      expect(y).toBeGreaterThanOrEqual(r.y - 0.5);
      expect(x + out.width * k).toBeLessThanOrEqual(r.x + r.w + 0.5);
      expect(y + out.height * k).toBeLessThanOrEqual(r.y + r.h + 0.5);
    }
  });

  it("refuses a template without a diagram region or a title element", () => {
    const t = DEFAULT_DIAGRAM_TEMPLATES["diagram-dark"]!;
    expect(() => buildKitSlide(out, { ...t, diagram: undefined }, "T")).toThrow(/diagram region/);
    expect(() => buildKitSlide(out, { ...t, elements: {} }, "T")).toThrow(/"title"/);
  });

  it("the default templates survive the template file format, diagram region included", async () => {
    const { parseTemplate, serializeTemplate } = await import("../src/model/template");
    for (const t of Object.values(DEFAULT_DIAGRAM_TEMPLATES)) {
      const again = parseTemplate(serializeTemplate(t));
      expect(again.diagram).toEqual(t.diagram);
      expect(again.elements).toEqual(t.elements);
      expect(again.canvas).toEqual(t.canvas);
    }
  });

  it("warns when the diagram would be shown small", () => {
    const cols = Array.from({ length: 8 }, (_, i) => ({ id: `N${i}`, title: "A long card title here", sub: "and a long sub line of text", eyebrow: "WIDE LABEL", col: i }));
    const wide = build({ nodes: cols, edges: [], steps: [{ name: "all", nodes: cols.map((c) => c.id) }] });
    expect(buildKitSlide(wide, DEFAULT_DIAGRAM_TEMPLATES["diagram-dark"]!, "T").warnings.join()).toContain("shown at");
    expect(buildKitSlide(out, DEFAULT_DIAGRAM_TEMPLATES["diagram-dark"]!, "T").warnings).toEqual([]);
  });

  it("keeps everything inside the canvas and puts columns left to right", () => {
    const doc = parse(out.svg);
    const x = (id: string) => Number(doc.querySelector(`#n-${id} rect`)!.getAttribute("x"));
    expect(x("W")).toBeLessThan(x("S"));
    expect(x("S")).toBeLessThan(x("H"));
    expect(x("H")).toBeLessThan(x("DA"));
    expect(x("DA")).toBeLessThan(x("HP"));
    for (const r of doc.querySelectorAll("g[id^=n-] > rect:first-child")) {
      expect(Number(r.getAttribute("x")) + Number(r.getAttribute("width"))).toBeLessThanOrEqual(out.width);
      expect(Number(r.getAttribute("y")) + Number(r.getAttribute("height"))).toBeLessThanOrEqual(out.height);
    }
  });

  it("escapes text", () => {
    const o = build({ ...example, nodes: [{ ...example.nodes[0], title: "x < y" }], edges: [], steps: [{ name: "s", nodes: ["W"] }] });
    expect(o.svg).toContain("x &lt; y");
    expect(o.svg).not.toContain("<b>");
  });
});

describe("diagram kit: the spec is checked", () => {
  const bad = (patch: Record<string, unknown>, message: RegExp) => expect(() => build({ ...example, ...patch })).toThrow(message);
  it("rejects an unknown icon, tone, edge type and node", () => {
    bad({ nodes: [{ ...example.nodes[0], icon: "rocket" }], edges: [], steps: [{ name: "s", nodes: ["W"] }] }, /no icon "rocket"/);
    bad({ nodes: [{ ...example.nodes[0], tone: "teal" }], edges: [], steps: [{ name: "s", nodes: ["W"] }] }, /no tone "teal"/);
    bad({ edges: [{ from: "W", to: "S", type: "wavy" }] }, /no edge type "wavy"/);
    bad({ edges: [{ from: "W", to: "NOPE" }] }, /unknown node/);
  });
  it("rejects a node in no step and a node in two", () => {
    bad({ steps: [{ name: "only", nodes: ["W"] }] }, /is in no step/);
    bad({ steps: [{ name: "a", nodes: example.nodes.map((n: { id: string }) => n.id) }, { name: "b", nodes: ["W"] }] }, /in two steps/);
  });
  it("rejects a duplicate id and a bad id", () => {
    bad({ nodes: [example.nodes[0], example.nodes[0]], steps: [{ name: "s", nodes: ["W"] }], edges: [] }, /Two nodes/);
    bad({ nodes: [{ ...example.nodes[0], id: "1 bad" }], steps: [{ name: "s", nodes: ["1 bad"] }], edges: [] }, /ids are letters/);
  });
});

describe("diagram kit: kit data", () => {
  it("a project's kit is merged over the default and extra icons are added", () => {
    const merged = loadKit({ colors: { accent: "#ff0000" }, tones: { teal: "#14b8a6" } }, { rocket: "<path d='M1 1'/>" });
    expect(merged.kit.colors.accent).toBe("#ff0000");
    expect(merged.kit.colors.bg).toBe(DEFAULT_KIT.colors.bg); // untouched
    expect(merged.kit.tones.teal).toBe("#14b8a6");
    expect(merged.kit.tones.amber).toBe(DEFAULT_KIT.tones.amber);
    expect(merged.icons.rocket).toBeDefined();
    expect(merged.icons.globe).toBe(DEFAULT_ICONS.globe);
    expect(mergeKit({ a: [1, 2] }, { a: [3] })).toEqual({ a: [3] });
  });

  it("an icon file must be plain shapes", () => {
    const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inner}</svg>`;
    expect(parseIconSvg(wrap('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/>'))).toContain("circle");
    for (const evil of ['<script>alert(1)</script>', '<path d="M0 0" onclick="x()"/>', '<image href="http://x/y.png"/>', '<path d="M0 0" style="fill:url(http://x)"/>', "<text>hi</text>", "<foreignObject/>"]) {
      expect(parseIconSvg(wrap(evil)), evil).toBeNull();
    }
    expect(parseIconSvg("not svg")).toBeNull();
    for (const inner of Object.values(DEFAULT_ICONS)) expect(parseIconSvg(wrap(inner))).not.toBeNull();
  });
});
