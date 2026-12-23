import { describe, expect, it } from "vitest";
import { MetaSchema } from "../src/model/presentation";
import { newElementId, parseTemplate, serializeTemplate, canvasImageProp, searchTemplates, templateFolderName, templateAssets, templateSvg, templateToMeta, TemplateError, type Template } from "../src/model/template";
import { wrapText } from "../src/model/textWrap";

const sample = (): Template => ({
  title: "Timeline",
  type: "flow",
  description: "Cards on a dark ground",
  whenToUse: ["Showing a history", "A roadmap"],
  tags: ["timeline", "infographic"],
  canvas: { width: 640, height: 800, background: "#262626" },
  elements: {
    title: { kind: "text", x: 40, y: 30, text: "EVOLUTION\nOF TECH", fontSize: 48, color: "#ffffff", bold: true, w: 560, align: "right" },
    card1: { kind: "shape", form: "rect", x: 60, y: 200, w: 260, h: 160, fill: "#ffffff", radius: 12, shadow: { dx: 14, dy: 14, color: "#a3a3a3" } },
    dot1: { kind: "shape", form: "ellipse", x: 200, y: 170, w: 70, h: 70, fill: "#dedbd2" },
    icon1: { kind: "image", x: 212, y: 182, w: 46, h: 46, asset: "server.png", alt: "A server" },
    link1: { kind: "line", points: [330, 220, 420, 220, 420, 300], color: "#ffffff", width: 3, dash: [0.1, 9], arrow: true },
  },
  groups: { y1950: { name: "1950", notes: "The first computer", elements: ["card1", "dot1", "icon1"] } },
});

describe("template yaml", () => {
  it("round-trips every kind of element, the canvas and the groups", () => {
    const t = sample();
    expect(parseTemplate(serializeTemplate(t))).toEqual(t);
  });
  it("keeps the order of the elements (the first is at the back)", () => {
    expect(Object.keys(parseTemplate(serializeTemplate(sample())).elements)).toEqual(["title", "card1", "dot1", "icon1", "link1"]);
  });
  it("says which element is wrong", () => {
    const bad = serializeTemplate(sample()).replace('"fill": "#ffffff"', '"fill": "white"');
    expect(() => parseTemplate(bad)).toThrow(TemplateError);
    expect(() => parseTemplate(bad)).toThrow(/card1/);
    expect(() => parseTemplate("canvas:\n  width: 5\n  height: 5\n")).toThrow(/canvas/);
  });
  it("drops group members that are not elements", () => {
    const text = serializeTemplate({ ...sample(), groups: { g: { name: "G", notes: "", elements: ["card1", "ghost"] } } });
    expect(parseTemplate(text).groups.g!.elements).toEqual(["card1"]);
  });
});

describe("a slide made from a template", () => {
  it("is a valid SVG slide with a background, every element as a prop and the groups as steps", () => {
    const t = sample();
    const m = templateToMeta(t, (a) => `copy-${a}`);
    const meta = MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...m });
    expect(meta.props!.map((p) => p.id)).toEqual(["title", "card1", "dot1", "icon1", "link1"]);
    expect(meta.groups).toHaveLength(1);
    expect(meta.groups[0]!.props).toEqual(["card1", "dot1", "icon1"]);
    expect(meta.base).toBeUndefined();
    const image = meta.props!.find((p) => p.id === "icon1");
    expect(image).toMatchObject({ kind: "image", asset: "copy-server.png" });
    const line = meta.props!.find((p) => p.id === "link1");
    expect(line).toMatchObject({ kind: "drawing", x: 330, y: 220, w: 90, h: 80, arrow: true, dash: [0.1, 9] });
    expect(templateSvg(t)).toContain('viewBox="0 0 640 800"');
    expect(templateSvg(t)).toContain('fill="#262626"');
  });
  it("puts an element in only one group", () => {
    const t = { ...sample(), groups: { a: { name: "A", notes: "", elements: ["card1"] }, b: { name: "B", notes: "", elements: ["card1", "dot1"] } } };
    expect(templateToMeta(t).groups.map((g) => g.props)).toEqual([["card1"], ["dot1"]]);
  });
});

describe("a transparent background", () => {
  it("round-trips and draws no fill behind the elements", () => {
    const t = { ...sample(), canvas: { width: 640, height: 800, background: "transparent" } };
    expect(parseTemplate(serializeTemplate(t)).canvas.background).toBe("transparent");
    expect(templateSvg(t)).toContain('fill="none"');
    expect(templateSvg(t)).not.toContain("transparent");
  });
  it("reads a bad background as white", () => {
    expect(parseTemplate(serializeTemplate(sample()).replace('"#262626"', '"nope"')).canvas.background).toBe("#ffffff");
  });
});

describe("helpers", () => {
  it("names a template's folder after its use", () => {
    expect(templateFolderName("Timeline: Infographic (dark)")).toBe("timeline-infographic-dark");
  });
  it("makes the next free element id", () => {
    expect(newElementId(sample(), "card")).toBe("card");
    expect(newElementId(sample(), "card1")).toBe("card12");
  });
  it("wraps text at spaces and keeps paragraphs", () => {
    const m = (s: string) => s.length * 10;
    expect(wrapText("one two three four", 100, m)).toEqual(["one two", "three four"]);
    expect(wrapText("a\n\nb", 100, m)).toEqual(["a", "", "b"]);
    expect(wrapText("unbreakable", 30, m)).toEqual(["unbreakable"]);
  });
});

import { readFileSync } from "node:fs";
describe("the sample template", () => {
  it("reads, round-trips and makes a valid slide", () => {
    const text = readFileSync("samples/project/templates/timeline-infographic/template.yaml", "utf8");
    const t = parseTemplate(text);
    expect(t.title).toBe("Timeline infographic");
    expect(Object.keys(t.groups)).toHaveLength(5);
    expect(parseTemplate(serializeTemplate(t))).toEqual(t);
    const meta = MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...templateToMeta(t) });
    expect(meta.props!.length).toBe(Object.keys(t.elements).length);
  });
});

describe("template type, when-to-use and search", () => {
  it("writes them to the YAML and reads them back", () => {
    const text = serializeTemplate(sample());
    expect(text).toContain('"type": "flow"');
    expect(text).toContain("\"when_to_use\":");
    const t = parseTemplate(text);
    expect(t.type).toBe("flow");
    expect(t.whenToUse).toEqual(["Showing a history", "A roadmap"]);
  });
  it("leaves them out when empty, and reads an old file without them", () => {
    const t = { ...sample(), type: "", whenToUse: [] };
    expect(serializeTemplate(t)).not.toMatch(/type|when_to_use/);
    expect(parseTemplate(serializeTemplate(t)).type).toBe("");
  });
  const list = [
    { title: "Timeline", type: "flow", description: "Cards", whenToUse: ["Showing a history"], tags: ["dates"] },
    { title: "Pros and cons", type: "comparison", description: "Two columns", whenToUse: ["Weighing a decision"], tags: ["decision"] },
  ];
  it("finds by type, tag, title, description and when-to-use; every word must match", () => {
    expect(searchTemplates(list, "")).toHaveLength(2);
    expect(searchTemplates(list, "flow").map((t) => t.title)).toEqual(["Timeline"]);
    expect(searchTemplates(list, "DECISION").map((t) => t.title)).toEqual(["Pros and cons"]);
    expect(searchTemplates(list, "history").map((t) => t.title)).toEqual(["Timeline"]);
    expect(searchTemplates(list, "two columns").map((t) => t.title)).toEqual(["Pros and cons"]);
    expect(searchTemplates(list, "flow decision")).toEqual([]);
  });
});

describe("shipped sample templates", () => {
  it.each([["timeline-infographic", "flow", 5], ["numbered-timeline", "flow", 10], ["key-highlights", "list", 6], ["isometric-stack", "stack", 9], ["triangle-trade-offs", "comparison", 5], ["section-opener", "title", 5], ["key-statement", "list", 3], ["summary-checklist", "list", 5], ["objective-lab", "list", 3], ["advantages-challenges", "list", 4], ["hub-and-spokes", "hierarchy", 6], ["sequential-flow", "flow", 6], ["fan-out-parallel", "flow", 4], ["quiz-statements", "list", 6], ["ED-lesson-opener", "title", 3], ["ED-big-statement", "title", 3], ["ED-big-stat", "comparison", 5], ["ED-process-loop", "flow", 7], ["ED-before-after", "comparison", 4], ["ED-code-terminal", "list", 6], ["ED-key-takeaways", "list", 5], ["ED-lesson-outro", "title", 4]] as const)("%s parses and makes a valid slide", async (name, type, steps) => {
    const fs = await import("node:fs");
    const t = parseTemplate(fs.readFileSync(`samples/project/templates/${name.startsWith("ED-") ? "EDv1/" : ""}${name}/template.yaml`, "utf8"));
    expect(t.type).toBe(type);
    const meta = MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...templateToMeta(t) });
    expect(meta.groups.length).toBe(steps);
  });
});

describe("the canvas picture", () => {
  const withPic = (background: string): Template => ({ ...sample(), canvas: { width: 640, height: 800, background, image: "back.png" } });
  it("is written, read back and counted among the template's images", () => {
    const t = withPic("#14104a");
    expect(parseTemplate(serializeTemplate(t)).canvas.image).toBe("back.png");
    expect(templateAssets(t)).toContain("back.png");
  });
  it("is the first prop of a slide, behind everything, over the whole canvas", () => {
    const meta = templateToMeta(withPic("#14104a"));
    expect(meta.props![0]).toMatchObject({ id: "background-image", kind: "image", asset: "back.png", x: 0, y: 0, w: 640, h: 800 });
  });
  it("is not drawn when the background is transparent", () => {
    expect(canvasImageProp(withPic("transparent"))).toBeNull();
    expect(templateToMeta(withPic("transparent")).props!.some((p) => p.id === "background-image")).toBe(false);
  });
  it("ignores a bad file name", () => {
    expect(parseTemplate(serializeTemplate(withPic("#14104a")).replace("back.png", "../x.exe")).canvas.image).toBeUndefined();
  });
});
