import { chromium } from 'playwright';
const src = `flowchart TD
    A([A: Start]) --> B[B: Receive request]
    B --> C{C: Valid input?}
    C -- Yes --> D[D: Process request]
    C -- No --> E[E: Show error]
    E --> B
    D --> F{F: Success?}
    F -- Yes --> G[G: Return result]
    F -- No --> H[H: Log failure]
    H --> E
    G --> I([I: End])
    B --> E
    B --> E
    subgraph S1[Sub one]
      X --> Y
    end
    G --> X
`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<div id="o"></div>');
await p.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });
const out = await p.evaluate(async (src) => {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  const { svg } = await mermaid.render('g1', src);
  document.getElementById('o').innerHTML = svg;
  const q = (sel) => [...document.querySelectorAll(sel)].map(e => ({
    tag: e.tagName, id: e.id, cls: e.getAttribute('class'),
    data: Object.fromEntries([...e.attributes].filter(a => a.name.startsWith('data-')).map(a => [a.name, a.value])),
    text: e.textContent.trim().slice(0, 30)
  }));
  return {
    nodes: q('g.node'), edgePaths: q('.edgePaths > *'), edgeLabels: q('g.edgeLabel'),
    clusters: q('g.cluster'), svg
  };
}, src);
import fs from 'fs';
fs.writeFileSync('out.svg', out.svg);
for (const k of ['nodes','edgePaths','edgeLabels','clusters']) { console.log('==', k, out[k].length); for (const e of out[k]) console.log(JSON.stringify(e)); }
await b.close();
