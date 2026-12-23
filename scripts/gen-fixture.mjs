// Renders tests/fixtures/*.mmd in headless Chromium with the real Mermaid build and
// writes <name>.svg and <name>.db.json next to them. Re-run after changing Mermaid versions.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const dir = "tests/fixtures";
const version = JSON.parse(fs.readFileSync("node_modules/mermaid/package.json", "utf8")).version;
fs.writeFileSync(path.join(dir, "MERMAID_VERSION"), version + "\n");
const b = await chromium.launch();
const page = await b.newPage();
await page.setContent('<div id="o"></div>');
await page.addScriptTag({ path: "node_modules/mermaid/dist/mermaid.min.js" });

for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".mmd"))) {
  const name = path.basename(f, ".mmd");
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  // keep this comment stripping in sync with src/diagram/stripComments.ts: fixtures contain no # comments
  const out = await page.evaluate(async (src) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    const d = await mermaid.mermaidAPI.getDiagramFromText(src);
    const { svg } = await mermaid.render("fx", src);
    return {
      svg,
      db: {
        edges: d.db.getEdges().map((e) => ({ id: e.id, start: e.start, end: e.end, text: e.text ?? "", stroke: e.stroke ?? "normal" })),
        subgraphs: d.db.getSubGraphs().map((s) => ({ id: s.id, nodes: s.nodes })),
        nodes: [...d.db.getVertices().values()].map((v) => ({ id: v.id, text: v.text ?? "", shape: v.type ?? "square", classes: v.classes ?? [] })),
      },
    };
  }, src);
  fs.writeFileSync(path.join(dir, `${name}.svg`), out.svg);
  fs.writeFileSync(path.join(dir, `${name}.db.json`), JSON.stringify(out.db, null, 2));
  console.log("wrote", name);
}
await b.close();
