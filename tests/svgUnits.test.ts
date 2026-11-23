import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "../src/diagram/svg/sanitize";
import { buildUnits, isBackground, isStrokeOnly } from "../src/diagram/svg/units";

const load = (name: string) => new DOMParser().parseFromString(sanitizeSvg(fs.readFileSync(`samples/svg/${name}`, "utf8")).svg, "image/svg+xml").documentElement;
const parse = (s: string) => new DOMParser().parseFromString(s, "image/svg+xml").documentElement;
const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe("buildUnits: layered-architecture.svg (ids, nested layout groups, a connector bundle)", () => {
  const { units, fixed } = buildUnits(load("layered-architecture.svg"));
  const keys = units.map((u) => u.key);

  it("leaves the background rect visible and unselectable", () => {
    expect(fixed.map((e) => e.getAttribute("id"))).toEqual(["background"]);
    expect(keys).not.toContain("g:background");
  });
  it("makes the title, the container and each box a unit", () => {
    for (const k of ["g:title", "g:cloud", "g:browser", "g:mobile-app", "g:api-gateway", "g:orders-service", "g:database", "g:cache"]) expect(keys, k).toContain(k);
  });
  it("splits a layer group: its band and label are one unit, its boxes are their own", () => {
    const band = units.find((u) => u.key === "g:layer-presentation")!;
    expect(band.leaves.map((l) => l.localName)).toEqual(["rect", "text"]);
    expect(units.find((u) => u.key === "g:browser")!.leaves.map((l) => l.localName)).toEqual(["rect", "text"]);
  });
  it("splits the connector bundle into one edge unit per arrow", () => {
    const arrows = units.filter((u) => u.key.startsWith("g:a-"));
    expect(arrows.map((u) => u.key).sort()).toEqual(["g:a-browser-gateway", "g:a-gateway-cache", "g:a-gateway-orders", "g:a-mobile-orders", "g:a-orders-database"]);
    expect(arrows.every((u) => u.kind === "edge" && u.leaves.length === 1)).toBe(true);
    expect(keys).not.toContain("g:arrows");
  });
  it("counts 16 units", () => expect(units).toHaveLength(16));
});

describe("buildUnits: flat-no-ids.svg (no ids, siblings)", () => {
  const { units, fixed } = buildUnits(load("flat-no-ids.svg"));
  it("keys every unit by its position, since there are no ids", () => {
    expect(units.every((u) => /^p:\d+$/.test(u.key))).toBe(true);
    expect(new Set(units.map((u) => u.key)).size).toBe(units.length);
  });
  it("makes a shape and its label separate units, and finds the background", () => {
    expect(fixed).toHaveLength(1);
    expect(units).toHaveLength(13);
  });
  it("recognises connectors as edges", () => {
    expect(units.filter((u) => u.kind === "edge").map((u) => u.leaves[0].localName)).toEqual(["line", "polyline", "line", "polyline", "path"]);
  });
});

describe("buildUnits: steps-convention.svg", () => {
  it("makes one unit per step group, plus the title", () => {
    const { units } = buildUnits(load("steps-convention.svg"));
    expect(units.map((u) => u.key)).toEqual(["g:title", "g:step-1", "g:step-2", "g:step-3"]);
    expect(units.find((u) => u.key === "g:step-2")!.leaves).toHaveLength(3);
  });
});

describe("buildUnits: Excalidraw export", () => {
  const { units, fixed } = buildUnits(load("excalidraw-plain.svg"));
  it("makes each top-level element a unit and keeps the arrow's three strokes together", () => {
    expect(fixed).toHaveLength(1);
    expect(units).toHaveLength(14);
    expect(units.filter((u) => u.leaves.length === 3)).toHaveLength(2);
  });
  it("proposes a shaft plus head strokes as an arrow (the browser then drops closed outlines such as transparent boxes)", () => {
    const arrows = units.filter((u) => u.leaves.length === 3);
    expect(arrows.every((u) => u.kind === "edge")).toBe(true);
    expect(units.filter((u) => u.leaves.some((l) => l.localName === "text")).every((u) => u.kind === "node")).toBe(true);
  });
  it("gives the same keys to the export with the scene embedded", () => {
    expect(buildUnits(load("excalidraw-embed.svg")).units.map((u) => u.key)).toEqual(units.map((u) => u.key));
  });
});

describe("buildUnits: rules", () => {
  it("looks through wrapper groups to the real content", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><g id="outer"><g transform="scale(2)"><rect id="a" width="5" height="5"/><rect id="b" x="10" width="5" height="5"/></g></g></svg>`);
    expect(buildUnits(svg).units.map((u) => u.key)).toEqual(["g:a", "g:b"]);
  });
  it("does not use an id that appears twice", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><rect id="x" width="5" height="5"/><rect id="x" x="9" width="5" height="5"/><rect id="y" x="20" width="5" height="5"/></svg>`);
    expect(buildUnits(svg).units.map((u) => u.key)).toEqual(["p:0", "p:1", "g:y"]);
  });
  it("prefers the original id when the renderer has prefixed it", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><rect id="dp1-a" data-dp-id="a" width="5" height="5"/></svg>`);
    expect(buildUnits(svg).units[0].key).toBe("g:a");
  });
  it("ignores definitions, metadata and empty masks when counting positions", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><defs><marker id="m"/></defs><metadata/><mask/><rect width="5" height="5"/><rect x="9" width="5" height="5"/></svg>`);
    expect(buildUnits(svg).units.map((u) => u.key)).toEqual(["p:0", "p:1"]);
  });
  it("does not split a group of shapes that merely include one stroke-only line", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><g id="box"><rect width="5" height="5"/><path d="M0 0L9 9" stroke="#000" fill="none"/></g><g id="two"><rect x="20" width="5" height="5"/></g></svg>`);
    expect(buildUnits(svg).units.map((u) => u.key)).toEqual(["g:box", "g:two"]);
  });
  it("keeps one unit when child groups have no ids", () => {
    const svg = parse(`<svg ${NS} viewBox="0 0 100 100"><g id="pair"><g><rect width="5" height="5"/></g><g><rect x="9" width="5" height="5"/></g></g><rect id="z" x="30" width="5" height="5"/></svg>`);
    const { units } = buildUnits(svg);
    expect(units.map((u) => u.key)).toEqual(["g:pair", "g:z"]);
    expect(units[0].leaves).toHaveLength(2);
  });
  it("an SVG with nothing in it has no units", () => {
    expect(buildUnits(parse(`<svg ${NS} viewBox="0 0 10 10"><defs/></svg>`))).toEqual({ units: [], fixed: [] });
  });
});

describe("isBackground and isStrokeOnly", () => {
  const vb = { x: 0, y: 0, w: 100, h: 50 };
  const el = (xml: string) => parse(`<svg ${NS}>${xml}</svg>`).firstElementChild!;
  it("a rect covering the canvas is the background, also with percent sizes and a small margin", () => {
    expect(isBackground(el('<rect width="100" height="50"/>'), vb)).toBe(true);
    expect(isBackground(el('<rect width="100%" height="100%"/>'), vb)).toBe(true);
    expect(isBackground(el('<rect x="-1" y="-1" width="102" height="52"/>'), vb)).toBe(true);
  });
  it("a smaller rect, or a transformed one, is not", () => {
    expect(isBackground(el('<rect width="60" height="50"/>'), vb)).toBe(false);
    expect(isBackground(el('<rect width="100" height="50" transform="translate(5)"/>'), vb)).toBe(false);
    expect(isBackground(el('<circle r="100"/>'), vb)).toBe(false);
  });
  it("stroke-only needs a stroke and no fill, taken from the element, its style, or a parent group", () => {
    expect(isStrokeOnly(el('<path d="M0 0L1 1" fill="none" stroke="#000"/>'))).toBe(true);
    expect(isStrokeOnly(el('<path d="M0 0L1 1" style="fill:none;stroke:#000"/>'))).toBe(true);
    expect(isStrokeOnly(el('<g fill="none" stroke="#000"><path d="M0 0L1 1"/></g>').firstElementChild!)).toBe(true);
    expect(isStrokeOnly(el('<path d="M0 0L1 1" stroke="#000"/>'))).toBe(false); // filled by default
    expect(isStrokeOnly(el('<path d="M0 0L1 1" fill="none"/>'))).toBe(false); // nothing drawn
    expect(isStrokeOnly(el('<rect fill="none" stroke="#000"/>'))).toBe(false);
  });
});
