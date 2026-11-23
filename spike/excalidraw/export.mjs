// Spike: render real Excalidraw SVG exports of a small architecture scene.
// Variants: base, embed (embedScene), moved (box B shifted + title edited) to test re-export stability.
import { chromium } from 'playwright';
import fs from 'fs';

const b = await chromium.launch();
const p = await b.newPage();
await p.setContent('<html><body></body></html>');
await p.addScriptTag({ path: 'excalidraw/bundle.js' });

const out = await p.evaluate(async () => {
  let idx = 0;
  const base = (o) => ({
    angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
    strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null,
    roundness: null, seed: 1 + idx, version: 1, versionNonce: 1 + idx, isDeleted: false,
    boundElements: null, updated: 1, link: null, locked: false,
    index: 'a' + String(idx++).padStart(2, '0'), ...o,
  });
  const rect = (id, x, y, w, h, extra = {}) =>
    base({ id, type: 'rectangle', x, y, width: w, height: h, roundness: { type: 3 }, ...extra });
  const text = (id, t, x, y, extra = {}) =>
    base({
      id, type: 'text', x, y, width: t.length * 10, height: 25, text: t, originalText: t,
      fontSize: 20, fontFamily: 5, textAlign: 'center', verticalAlign: 'middle',
      containerId: null, autoResize: true, lineHeight: 1.25, ...extra,
    });
  const arrow = (id, x, y, dx, dy, s, e, extra = {}) =>
    base({
      id, type: 'arrow', x, y, width: Math.abs(dx), height: Math.abs(dy),
      points: [[0, 0], [dx, dy]], lastCommittedPoint: null,
      startBinding: s && { elementId: s, focus: 0, gap: 4 }, endBinding: e && { elementId: e, focus: 0, gap: 4 },
      startArrowhead: null, endArrowhead: 'arrow', elbowed: false, roundness: { type: 2 }, ...extra,
    });

  const build = (variant) => {
    const bx = variant === 'moved' ? 340 : 300;
    const title = variant === 'moved' ? 'Request flow v2' : 'Request flow';
    const els = [
      text('title', title, 150, 10),
      // dashed container ("VPC") around B and C
      rect('vpc', 270, 70, 400, 170, { strokeStyle: 'dashed', backgroundColor: '#e7f5ff' }),
      text('vpc-label', 'VPC', 280, 78, { textAlign: 'left', verticalAlign: 'top' }),
      // labelled boxes: rectangle + bound text
      rect('A', 40, 120, 140, 70, { boundElements: [{ type: 'text', id: 'A-t' }, { type: 'arrow', id: 'ab' }] }),
      text('A-t', 'Client', 70, 142, { containerId: 'A' }),
      rect('B', bx, 120, 140, 70, { backgroundColor: '#ffec99',
        boundElements: [{ type: 'text', id: 'B-t' }, { type: 'arrow', id: 'ab' }, { type: 'arrow', id: 'bc' }] }),
      text('B-t', 'API', bx + 45, 142, { containerId: 'B' }),
      rect('C', 500, 120, 140, 70, { boundElements: [{ type: 'text', id: 'C-t' }, { type: 'arrow', id: 'bc' }] }),
      text('C-t', 'DB', 545, 142, { containerId: 'C' }),
      arrow('ab', 184, 155, bx - 188, 0, 'A', 'B', { }),
      arrow('bc', bx + 144, 155, 500 - bx - 148, 0, 'B', 'C'),
      // grouped pair (two shapes sharing a groupId) and a loose label
      rect('G1', 40, 260, 80, 50, { groupIds: ['grp1'] }),
      rect('G2', 130, 260, 80, 50, { groupIds: ['grp1'] }),
      text('note', 'cache pair', 40, 320, { textAlign: 'left', verticalAlign: 'top' }),
    ];
    return els;
  };
  const res = {};
  for (const [name, variant, embed] of [['base', 'base', false], ['embed', 'base', true], ['moved', 'moved', false]]) {
    const svg = await window.exportScene({
      type: 'svg',
      data: { elements: build(variant), appState: { viewBackgroundColor: '#ffffff' } },
      config: { padding: 20, embedScene: embed },
    });
    res[name] = new XMLSerializer().serializeToString(svg);
  }
  return res;
});
for (const [k, v] of Object.entries(out)) fs.writeFileSync(`excalidraw/${k}.svg`, v);
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
await b.close();
