// Spike: (1) map embed payload ids onto top-level <g> by DOM order, (2) measure bboxes in Chromium,
// (3) test the "text inside smallest enclosing shape" glue heuristic against ground truth (containerId).
import { chromium } from 'playwright';
import fs from 'fs';
import zlib from 'zlib';

const svgText = fs.readFileSync('excalidraw/embed.svg', 'utf8');
const b64 = svgText.match(/payload-start -->([A-Za-z0-9+/=]+)<!--/)[1];
const o = JSON.parse(Buffer.from(b64, 'base64').toString('latin1'));
const scene = JSON.parse(zlib.inflateSync(Buffer.from(o.encoded, 'latin1')).toString('utf8'));
const els = scene.elements;

const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<div id="o"></div>');
await p.evaluate((s) => { document.getElementById('o').innerHTML = s; }, svgText);
const tops = await p.evaluate(() => {
  const svg = document.querySelector('#o svg');
  return [...svg.children]
    .filter((c) => c.tagName === 'g')
    .map((g) => {
      const r = g.getBoundingClientRect();
      return { tag: g.tagName, hasText: !!g.querySelector('text'), paths: g.querySelectorAll('path').length,
        x: r.x, y: r.y, w: r.width, h: r.height };
    });
});
console.log('top-level g:', tops.length, 'scene elements:', els.length);
const typeOk = tops.every((t, i) => (els[i].type === 'text') === t.hasText);
console.log('DOM order <-> element order, text/non-text agree:', typeOk);

// Heuristic: each text joins the smallest non-text shape whose bbox fully contains it.
const items = tops.map((t, i) => ({ ...t, id: els[i].id, type: els[i].type, containerId: els[i].containerId }));
const area = (t) => t.w * t.h;
const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
let correctBound = 0, boundTotal = 0;
for (const t of items.filter((i) => i.type === 'text')) {
  const host = items.filter((s) => s.type !== 'text' && s.type !== 'arrow' && inside(t, s)).sort((a, b) => area(a) - area(b))[0];
  const truth = t.containerId;
  console.log(`text ${t.id.padEnd(9)} heuristic host: ${(host?.id ?? '-').padEnd(4)} truth(containerId): ${truth ?? '(loose)'}`);
  if (truth) { boundTotal++; if (host?.id === truth) correctBound++; }
}
console.log(`bound text recovered: ${correctBound}/${boundTotal}`);
// Arrow endpoints: nearest shapes to the arrow bbox ends vs truth bindings
for (const a of items.filter((i) => i.type === 'arrow')) {
  const near = (px, py) => items.filter((s) => s.type === 'rectangle')
    .map((s) => ({ id: s.id, d: Math.max(0, s.x - px, px - (s.x + s.w)) + Math.max(0, s.y - py, py - (s.y + s.h)) }))
    .sort((u, v) => u.d - v.d)[0];
  const st = near(a.x, a.y + a.h / 2), en = near(a.x + a.w, a.y + a.h / 2);
  const e = els.find((x) => x.id === a.id);
  console.log(`arrow ${a.id}: heuristic ${st.id}->${en.id} (d ${st.d.toFixed(0)},${en.d.toFixed(0)}) truth ${e.startBinding?.elementId}->${e.endBinding?.elementId}`);
}
await b.close();
