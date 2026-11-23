import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanCss, isSafeUrl, scopeCss } from "../src/diagram/svg/css";
import { sanitizeSvg } from "../src/diagram/svg/sanitize";

const sample = (name: string) => fs.readFileSync(`samples/svg/${name}`, "utf8");
const parse = (svg: string) => new DOMParser().parseFromString(svg, "image/svg+xml");

describe("scopeCss", () => {
  it("prefixes every selector, including comma lists", () => {
    expect(scopeCss("rect, .a > b { fill: red }")).toBe("svg.dp-svg rect, svg.dp-svg .a > b{ fill: red }\n");
  });
  it("turns page-level selectors into the diagram itself", () => {
    expect(scopeCss("body { margin: 0 } svg { x: y } :root { --c: 1 }")).toBe("svg.dp-svg{ margin: 0 }\nsvg.dp-svg{ x: y }\nsvg.dp-svg{ --c: 1 }\n");
  });
  it("keeps font-face and keyframes, scopes inside media, drops other at-rules", () => {
    const out = scopeCss('@charset "utf-8"; @import url(x.css); @font-face { font-family: F; src: url(#f) } @keyframes k { from { a: 1 } } @media print { g { b: 2 } } @page { c: 3 }');
    expect(out).toContain("@font-face{ font-family: F; src: url(#f) }");
    expect(out).toContain("@keyframes k{ from { a: 1 } }");
    expect(out).toContain("@media print{svg.dp-svg g{ b: 2 }\n}");
    expect(out).not.toMatch(/@import|@charset|@page/);
  });
  it("does not split a selector on a comma inside parentheses", () => {
    expect(scopeCss(":is(a, b) { x: y }")).toBe("svg.dp-svg :is(a, b){ x: y }\n");
  });
});

describe("cleanCss", () => {
  it("removes imports, scripting hooks and outside urls but keeps local references", () => {
    const out = cleanCss("@import url(https://x/a.css); a { fill: url(#g); background: url(https://x/p.png); width: expression(alert(1)); behavior: url(x.htc) } b { x: url(data:image/png;base64,AAAA) }");
    expect(out).not.toMatch(/@import|https|expression\(|behavior/);
    expect(out).toContain("url(#g)");
    expect(out).toContain("url(data:image/png;base64,AAAA)");
  });
  it("only embedded images and same-file references are safe urls", () => {
    expect(isSafeUrl("#a")).toBe(true);
    expect(isSafeUrl("data:image/png;base64,AA")).toBe(true);
    for (const bad of ["https://a/b", "//a/b", "javascript:1", "data:text/html,x", "file:///etc/passwd", "a.svg#b"]) expect(isSafeUrl(bad)).toBe(false);
  });
});

describe("sanitizeSvg: hostile.svg", () => {
  const { svg, warnings } = sanitizeSvg(sample("hostile.svg"));
  const doc = parse(svg);

  it("removes scripts, handlers, scripted links and animation", () => {
    expect(doc.querySelector("script")).toBeNull();
    expect(svg).not.toMatch(/javascript:/i);
    expect(svg).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(doc.querySelector("animate, set")).toBeNull();
    expect(svg).not.toMatch(/__dpPwned/);
  });
  it("removes every reference to an outside file", () => {
    expect(svg).not.toMatch(/example\.invalid/);
    expect(svg).not.toMatch(/@import/);
  });
  it("keeps the harmless content", () => {
    expect(doc.getElementById("ok-box")).not.toBeNull();
    expect(doc.getElementById("ok-text")?.textContent).toBe("Safe box");
  });
  it("drops foreignObject and everything in it", () => {
    expect(doc.getElementById("html")).toBeNull();
    expect(svg).not.toMatch(/foreignObject|Text in HTML|xhtml/i);
  });
  it("tells the author what happened", () => {
    expect(warnings.join(" ")).toMatch(/outside files/);
    expect(warnings.join(" ")).toMatch(/animation/);
    expect(warnings.join(" ")).toMatch(/foreignObject/);
  });
  it("confines the file's own css to the diagram", () => {
    const css = parse(svg).querySelector("style")!.textContent!;
    expect(css.trim().startsWith("svg.dp-svg rect")).toBe(true);
    expect(css).not.toMatch(/(^|\n)\s*rect\s*\{/);
  });
});

describe("sanitizeSvg: normalising", () => {
  it("adds a viewBox from width and height and makes the width fluid", () => {
    const root = parse(sanitizeSvg(sample("flat-no-ids.svg")).svg).documentElement;
    expect(root.getAttribute("viewBox")).toBe("0 0 560 260");
    expect(root.getAttribute("width")).toBe("100%");
    expect(root.hasAttribute("height")).toBe(false);
    expect(root.getAttribute("style")).toContain("max-width:560px");
    expect(root.getAttribute("class")).toContain("dp-svg");
  });
  it("keeps an existing viewBox and warns when there is no size at all", () => {
    expect(parse(sanitizeSvg(sample("steps-convention.svg")).svg).documentElement.getAttribute("viewBox")).toBe("0 0 600 220");
    const bare = sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    expect(bare.warnings.join(" ")).toMatch(/800 by 600/);
  });
  it("leaves clean files without warnings", () => {
    for (const f of ["layered-architecture.svg", "flat-no-ids.svg", "steps-convention.svg", "excalidraw-plain.svg"]) expect(sanitizeSvg(sample(f)).warnings, f).toEqual([]);
  });
  it("keeps ids, groups and text of a clean file", () => {
    const doc = parse(sanitizeSvg(sample("layered-architecture.svg")).svg);
    for (const id of ["cloud", "layer-presentation", "browser", "arrows", "a-gateway-orders", "arrow"]) expect(doc.getElementById(id), id).not.toBeNull();
    expect(doc.querySelectorAll("text").length).toBe(11);
  });
  it("keeps the inlined font of an Excalidraw export, and its embedded scene payload is harmless text", () => {
    const { svg } = sanitizeSvg(sample("excalidraw-embed.svg"));
    expect(svg).toContain("@font-face");
    expect(svg).not.toMatch(/<script/i);
  });
});

describe("sanitizeSvg: foreignObject", () => {
  const draw = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><switch><foreignObject width="100" height="50"><div xmlns="http://www.w3.org/1999/xhtml">HTML label</div></foreignObject><text x="50" y="25">Fallback</text></switch></svg>';
  it("keeps the plain text fallback that draw.io writes beside it", () => {
    const out = sanitizeSvg(draw);
    expect(out.svg).toContain("Fallback");
    expect(out.svg).not.toContain("HTML label");
    expect(out.warnings.join(" ")).toMatch(/foreignObject/);
  });
});

describe("sanitizeSvg: rejects", () => {
  it.each([
    ["not xml", "<svg"],
    ["not svg", "<html xmlns='http://www.w3.org/1999/xhtml'><body/></html>"],
    ["wrong namespace", "<svg><rect/></svg>"],
    ["empty", ""],
  ])("%s", (_n, text) => expect(() => sanitizeSvg(text)).toThrow(/not a valid SVG/));
  it("an oversized file", () => expect(() => sanitizeSvg("<svg xmlns='http://www.w3.org/2000/svg'>" + " ".repeat(5_000_001) + "</svg>")).toThrow(/larger than/));
});
