// Renders each samples/svg/*.svg through <img> (scripts do not run there) and screenshots a contact sheet.
import { chromium } from 'playwright';
import fs from 'fs';
const dir = '../samples/svg';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg'));
const out = process.argv[2] ?? 'svg-sheet.png';
const html = '<body style="margin:0;background:#ddd;font:12px sans-serif;display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:8px">' +
  files.map((f) => `<div style="background:#fff;padding:4px"><div>${f}</div><img style="max-width:100%;max-height:300px" src="data:image/svg+xml;base64,${fs.readFileSync(`${dir}/${f}`).toString('base64')}"></div>`).join('') + '</body>';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1300, height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.setContent(html);
await p.waitForTimeout(500);
const sizes = await p.evaluate(() => [...document.images].map((i) => [i.naturalWidth, i.naturalHeight]));
console.log(files.map((f, i) => `${f}: ${sizes[i]}`).join('\n'));
console.log('page errors:', errs.length);
await p.screenshot({ path: out, fullPage: true });
await b.close();
