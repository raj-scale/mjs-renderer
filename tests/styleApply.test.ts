import { describe, expect, it } from "vitest";
import { loadFixture } from "./helpers";
import { applyDiagramStyle, rgba, styleInitDirective } from "../src/diagram/style/apply";
import { classify, optionsFromMapping } from "../src/model/style/classify";
import { loadBundledTheme } from "../src/model/style/themes";
import { type DbInfo } from "../src/diagram/elements";
import fs from "node:fs";

function styled(themeName = "modern-dark-lime", uid = "1") {
  const { svg, index } = loadFixture("fixture-decision");
  const db: DbInfo = JSON.parse(fs.readFileSync("tests/fixtures/fixture-decision.db.json", "utf8"));
  const { theme } = loadBundledTheme(themeName);
  applyDiagramStyle(svg, index, classify(db as never, optionsFromMapping(theme.mapping)), theme, { uid });
  return { svg, index, theme, db };
}
// jsdom reports #RRGGBB as rgb(r, g, b)
const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const shape = (svg: SVGElement, id: string) => svg.querySelector<SVGElement>(`g.node[id^="fx-flowchart-${id}-"] > .label-container, g.node[id^="fx-flowchart-${id}-"] > rect`)!;

describe("applyDiagramStyle", () => {
  it("keeps every element, its opacity, and adds no keyed elements", () => {
    const before = loadFixture("fixture-decision");
    const { svg, index } = styled();
    expect([...index.elements.keys()].sort()).toEqual([...before.index.elements.keys()].sort());
    for (const { els } of index.elements.values()) for (const e of els) expect(e.style.opacity).toBe("");
    expect(svg.querySelector("[data-dp-key]")).toBeNull();
    expect(svg.classList.contains("dp-styled")).toBe(true);
  });

  it("keeps the geometry of a diamond and rounds a plain box", () => {
    const { svg } = styled();
    const diamond = shape(svg, "R1");
    expect(diamond.tagName.toLowerCase()).toBe("polygon");
    expect(diamond.getAttribute("rx")).toBeNull();
    expect(diamond.getAttribute("points")).toBe(loadFixture("fixture-decision").svg.querySelector(`g.node[id^="fx-flowchart-R1-"] polygon`)!.getAttribute("points"));
    const reject = shape(svg, "D1");
    expect(reject.tagName.toLowerCase()).toBe("rect");
    const h = Number(reject.getAttribute("height"));
    expect(Number(reject.getAttribute("rx"))).toBeCloseTo(h / 2, 5); // a reject is a pill
  });

  it("paints by role: reject coral, end lime, edges by tone, with their own arrowheads", () => {
    const { svg } = styled();
    expect(shape(svg, "D1").style.getPropertyValue("stroke")).toBe(rgba("#FF5D5D", 0.6));
    expect(shape(svg, "D1").style.getPropertyPriority("stroke")).toBe("important");
    expect(shape(svg, "K").style.getPropertyValue("stroke")).toBe(rgba("#B6FF3B", 0.7));
    const go = svg.querySelector<SVGElement>('path[data-id="L_R1_R2_0"]')!;
    const bad = svg.querySelector<SVGElement>('path[data-id="L_R1_D1_0"]')!;
    expect(go.style.getPropertyValue("stroke")).toBe(rgb("#B6FF3B"));
    expect(bad.style.getPropertyValue("stroke")).toBe(rgb("#FF5D5D"));
    expect(go.style.getPropertyValue("stroke-width")).toBe("4px");
    expect(go.getAttribute("marker-end")).toBe("url(#dp1-ah-go)");
    expect(bad.getAttribute("marker-end")).toBe("url(#dp1-ah-reject)");
    expect(svg.querySelector("#dp1-ah-go path")!.getAttribute("fill")).toBe("#B6FF3B");
  });

  it("turns YES and NO labels into chips tinted by the edge's tone", () => {
    const { svg } = styled();
    const chip = svg.querySelector<HTMLElement>('g.edgeLabel .label[data-id="L_R1_D1_0"] span')!;
    expect(chip.style.getPropertyValue("border")).toContain(rgba("#FF5D5D", 0.8));
    expect(chip.style.getPropertyValue("border-radius")).toBe("20px");
    expect(chip.style.getPropertyValue("color")).toBe(rgb("#FF5D5D"));
  });

  it("styles zones, drops Mermaid's shadow filter, and paints a background first", () => {
    const { svg } = styled();
    const zone = svg.querySelector<SVGElement>("g.cluster > rect")!;
    expect(zone.getAttribute("rx")).toBe("48");
    expect(zone.style.getPropertyValue("filter")).toBe("none");
    expect(shape(svg, "R1").style.getPropertyValue("filter")).toBe("none");
    const bg = svg.querySelector("g.dp-bg")!;
    expect(bg.firstElementChild!.getAttribute("fill")).toBe("#0A0B0F");
    expect(svg.querySelector("g.dp-bg")!.compareDocumentPosition(svg.querySelector("g.root")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("uses the theme's colours, and ids from two copies never clash", () => {
    const light = styled("light-minimal", "2");
    expect(light.svg.querySelector("g.dp-bg")!.firstElementChild!.getAttribute("fill")).toBe("#F7F8FA");
    expect(light.svg.querySelector<SVGElement>('path[data-id="L_R1_R2_0"]')!.style.getPropertyValue("stroke")).toBe(rgb("#2F4BFF"));
    const a = styled("modern-dark-lime", "a");
    const ids = (s: SVGElement) => [...s.querySelectorAll("[id^='dp']")].map((e) => e.id);
    expect(ids(a.svg).some((id) => ids(light.svg).includes(id))).toBe(false);
  });
});

describe("styleInitDirective", () => {
  it("is a Mermaid init directive whose JSON survives Mermaid's quote rewriting", () => {
    const { theme } = loadBundledTheme("modern-dark-lime");
    const d = styleInitDirective(theme);
    expect(d).toMatch(/^%%\{init: \{.*\}\}%%\n$/);
    expect(d).not.toContain("'"); // Mermaid turns ' into ", which would break the JSON
    const json = JSON.parse(d.slice("%%{init: ".length, d.indexOf("}%%")));
    expect(json.themeVariables.fontSize).toBe("46px");
    expect(json.flowchart.nodeSpacing).toBe(60);
    expect(json.themeVariables.fontFamily).toContain("Inter");
  });
});

