import { chromium } from "playwright";
import fs from "node:fs";
const b = await chromium.launch(); const page = await b.newPage();
await page.setContent("<div></div>");
await page.addScriptTag({ path: "node_modules/mermaid/dist/mermaid.min.js" });
const src = `flowchart TB
  IN[("200")]:::keep
  subgraph P1["Pass 1"]
    R1{"Q?"}
    D1["a<br/>- 9"]
  end
  IN --> R1
  R1 -->|YES| D1
  R1 -- no --> X((c))
  X -.-> IN
  X ==> D1
`;
const out = await page.evaluate(async (src) => {
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  const d = await mermaid.mermaidAPI.getDiagramFromText(src);
  const v = d.db.getVertices();
  return { vtype: Object.prototype.toString.call(v), verts: [...(v instanceof Map ? v.entries() : Object.entries(v))].map(([k, x]) => [k, x]), edges: d.db.getEdges(), dir: d.db.getDirection?.() };
}, src);
console.log(JSON.stringify(out, null, 1));
await b.close();
