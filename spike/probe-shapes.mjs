import { chromium } from "playwright";
const b = await chromium.launch(); const page = await b.newPage();
await page.setContent("<div></div>");
await page.addScriptTag({ path: "node_modules/mermaid/dist/mermaid.min.js" });
const src = `flowchart TB
 a[r] --> b(rd) --> c([st]) --> d[[sub]] --> e[(cy)] --> f((ci)) --> g(((dc)))
 g --> h{rh} --> i{{hx}} --> j[/p1/] --> k[\\p2\\] --> l[/tr\\] --> m[\\inv/] --> n>od]
`;
const out = await page.evaluate(async (src) => {
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  const d = await mermaid.mermaidAPI.getDiagramFromText(src);
  return [...d.db.getVertices().values()].map((v) => v.id + ":" + v.type);
}, src);
console.log(out.join(" "));
await b.close();
