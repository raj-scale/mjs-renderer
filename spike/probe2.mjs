import { chromium } from 'playwright';
const src = `flowchart TD
    A --> B
    B -- Yes --> C
    B -- No --> D
    C --> D
    C --> D
    D -.-> A
    subgraph S1[Sub]
      X --> Y
    end
    subgraph S2
      Z
      subgraph S3
        W
      end
    end
    A --> X
    node-1 --> my_node
`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<div id="o"></div>');
await p.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });
const out = await p.evaluate(async (src) => {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  const r = {};
  const { svg } = await mermaid.render('g1', src);
  document.getElementById('o').innerHTML = svg;
  r.labels = [...document.querySelectorAll('g.edgeLabel')].map(e => e.outerHTML.slice(0, 400));
  r.edgeIds = [...document.querySelectorAll('.edgePaths > *')].map(e => e.getAttribute('data-id'));
  r.nodes = [...document.querySelectorAll('g.node')].map(e => e.id);
  r.clusters = [...document.querySelectorAll('g.cluster')].map(e => e.id + ' | ' + e.outerHTML.slice(0,200));
  r.edgeLabelsContainer = document.querySelector('.edgeLabels')?.outerHTML.slice(0, 300);
  try {
    const d = await mermaid.mermaidAPI.getDiagramFromText(src);
    r.dbType = d.type;
    r.edges = d.db.getEdges().map(e => ({ id: e.id, s: e.start, e: e.end, t: e.text }));
    r.vertices = Object.keys(d.db.getVertices ? Object.fromEntries(d.db.getVertices()) : {});
    r.subgraphs = d.db.getSubGraphs().map(s => ({ id: s.id, nodes: s.nodes }));
  } catch (e) { r.dbErr = String(e); }
  return r;
}, src);
console.log(JSON.stringify(out, null, 1));
await b.close();
