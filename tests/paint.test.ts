import { describe, expect, it } from "vitest";
import { declarations, paintElement, tint } from "../src/ui/paint";

const svgEl = (tag: string, style?: string) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  if (style !== undefined) e.setAttribute("style", style);
  return e as SVGElement;
};

describe("tint", () => {
  it("mixes a color with white", () => {
    expect(tint("#000000", 0.5)).toBe("#808080");
    expect(tint("#ff0000", 1)).toBe("#ff0000");
    expect(tint("#ff0000", 0)).toBe("#ffffff");
    expect(tint("#d97706", 0.22)).toMatch(/^#f[0-9a-f]{5}$/); // a pale orange
  });
});

describe("declarations", () => {
  it("draws a grouped node with the group's color, and tints it only when active", () => {
    expect(declarations("node", { color: "#2563eb", active: false, ungrouped: false })).toBe("stroke:#2563eb !important;stroke-width:3px !important");
    expect(declarations("node", { color: "#2563eb", active: true, ungrouped: false })).toContain("fill:#");
  });
  it("makes the active group's edges thicker rather than filled", () => {
    const d = declarations("edge", { color: "#2563eb", active: true, ungrouped: false });
    expect(d).toContain("stroke-width:4.5px");
    expect(d).not.toContain("fill:");
  });
  it("tints subgraphs lightly even when not active", () => {
    expect(declarations("subgraph", { color: "#2563eb", active: false, ungrouped: false })).toContain("fill:");
  });
  it("marks ungrouped elements dashed orange", () => {
    expect(declarations("node", { active: false, ungrouped: true })).toContain("stroke-dasharray:5 4");
    expect(declarations("edge", { active: false, ungrouped: true })).toContain("stroke:#f59e0b");
  });
  it("draws a selected element with a solid blue outline that wins over its group color and the ungrouped marker", () => {
    for (const state of [{ color: "#d97706", active: false, ungrouped: false }, { active: false, ungrouped: true }, { active: false, ungrouped: false }]) {
      const d = declarations("node", { ...state, selected: true }).split(";");
      expect(d.filter((x) => x.startsWith("stroke:")).at(-1)).toBe("stroke:#2563eb !important"); // the last stroke declaration decides
      expect(d.at(-1)).toBe("stroke-dasharray:none !important");
    }
    expect(declarations("edge", { active: false, ungrouped: false, selected: true })).toContain("stroke-width:4px");
    expect(declarations("node", { active: false, ungrouped: false, selected: false })).toBe("");
  });
  it("says nothing for an element with no group that is not ungrouped", () => {
    expect(declarations("node", { active: false, ungrouped: false })).toBe("");
  });
});

describe("paintElement", () => {
  it("places the group's styles after the diagram's own inline !important styles, so they win", () => {
    const g = svgEl("g");
    const rect = svgEl("rect", "fill:#fef08a !important;stroke:#a16207 !important");
    g.append(rect);
    paintElement([g], "node", { color: "#2563eb", active: true, ungrouped: false });
    const style = rect.getAttribute("style")!;
    expect(style.startsWith("fill:#fef08a !important;stroke:#a16207 !important;")).toBe(true); // original kept first
    expect(style.lastIndexOf("stroke:#2563eb")).toBeGreaterThan(style.indexOf("stroke:#a16207")); // ours comes later
    expect(style.lastIndexOf("fill:#")).toBeGreaterThan(style.indexOf("fill:#fef08a"));
  });

  it("restores the original style when the state is cleared, repeatedly, without accumulating", () => {
    const g = svgEl("g");
    const rect = svgEl("rect", "fill:#bfdbfe !important");
    g.append(rect);
    for (let i = 0; i < 3; i++) paintElement([g], "node", { color: "#2563eb", active: true, ungrouped: false });
    expect((rect.getAttribute("style")!.match(/stroke:#2563eb/g) ?? []).length).toBe(1);
    paintElement([g], "node", { active: false, ungrouped: false });
    expect(rect.getAttribute("style")).toBe("fill:#bfdbfe !important");
  });

  it("removes the style attribute entirely if there was none to begin with", () => {
    const g = svgEl("g");
    const rect = svgEl("rect");
    g.append(rect);
    paintElement([g], "node", { color: "#2563eb", active: false, ungrouped: false });
    expect(rect.getAttribute("style")).toContain("stroke:#2563eb");
    paintElement([g], "node", { active: false, ungrouped: false });
    expect(rect.hasAttribute("style")).toBe(false);
  });

  it("paints an edge's path but not its label", () => {
    const path = svgEl("path");
    const label = svgEl("g");
    paintElement([path, label], "edge", { color: "#2563eb", active: false, ungrouped: false });
    expect(path.getAttribute("style")).toContain("stroke:#2563eb");
    expect(label.hasAttribute("style")).toBe(false);
  });

  it("paints only a subgraph's own box, not the boxes of nodes inside it", () => {
    const cluster = svgEl("g");
    const box = svgEl("rect");
    const inner = svgEl("g");
    const innerRect = svgEl("rect");
    inner.append(innerRect);
    cluster.append(box, inner);
    paintElement([cluster], "subgraph", { color: "#2563eb", active: false, ungrouped: false });
    expect(box.getAttribute("style")).toContain("stroke:#2563eb");
    expect(innerRect.hasAttribute("style")).toBe(false);
  });
});
