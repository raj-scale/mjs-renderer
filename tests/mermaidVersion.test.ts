import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(p, "utf8");

describe("Mermaid version pin", () => {
  const installed = JSON.parse(read("node_modules/mermaid/package.json")).version as string;

  it("is an exact version in package.json", () => {
    const declared = JSON.parse(read("package.json")).dependencies.mermaid as string;
    expect(declared, "mermaid must be pinned without ^ or ~").toMatch(/^\d+\.\d+\.\d+$/);
    expect(declared).toBe(installed);
  });

  it("matches the version the SVG fixtures were generated with", () => {
    const fixtures = read("tests/fixtures/MERMAID_VERSION").trim();
    expect(
      installed,
      `Mermaid is ${installed} but tests/fixtures were generated with ${fixtures}. Run "npm run gen:fixture", then check that tests/elements.test.ts still passes: element ids (g.node, .edgePaths path[data-id], g.edgeLabel > g.label[data-id], g.cluster) and the diagram database (db.getEdges, db.getSubGraphs) are not a documented Mermaid API.`,
    ).toBe(fixtures);
  });
});
