import { chromium } from 'playwright';
const src = `flowchart TD
    A --> B
    B -- Yes --> C
    subgraph S1[Sub]
      C --> D
    end
`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<div id="o"></div>');
await p.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });
const out = await p.evaluate(async (src) => {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  const { svg } = await mermaid.render('g1', src);
  const o = document.getElementById('o'); o.innerHTML = svg;
  const s = o.querySelector('svg');
  const snap = () => [...s.querySelectorAll('g.node, .edgePaths > path, g.edgeLabel, g.cluster')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(','); }).join('|');
  const before = snap();
  s.querySelectorAll('g.node, .edgePaths > path, g.edgeLabel, g.cluster').forEach(e => { e.style.opacity = '0'; e.style.pointerEvents = 'none'; });
  const after = snap();
  const vb = s.getAttribute('viewBox'), w = s.style.maxWidth;
  // edge hit area
  const path = s.querySelector('.edgePaths > path');
  return { same: before === after, vb, w, strokeW: getComputedStyle(path).strokeWidth, markerEnd: path.getAttribute('marker-end'), dup: [...s.querySelectorAll('[id]')].map(e=>e.id).filter((x,i,a)=>a.indexOf(x)!==i) };
}, src);
console.log(JSON.stringify(out));
await b.close();
