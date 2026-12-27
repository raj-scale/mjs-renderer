#!/usr/bin/env node
/**
 * dp: the command line the AI uses to build Diagram Player presentations.
 *
 * It loads the app's own model code (src/model) through Vite's SSR loader, so what it writes is checked by the same
 * schemas the app uses. Run it from the repository root:
 *
 *   node skills/tools/dp.mjs <command> ...
 *
 * Commands (all paths are folders on disk; <project> is the project root that holds project.yaml):
 *   templates <project> [words...]            list templates, best match first
 *   template  <project> <folder>              everything about one template (elements, steps, what can be added)
 *   images    <project> [words...]            search the shared image library (always search first)
 *   new-image <project> <name> --svg f --description d --tags a,b [--reason why]   add a picture you drew (SVG) when nothing in the library fits
 *   new-section <project> <title>             create NN-Title/ with section.md
 *   new-presentation <section-dir> <title>    create NN-Title/ with presentation.json (--story <file.story.md> takes the folder name from the story file)
 *   new-story <section-dir> <title>           create NN-title.story.md in the section from the story template; its presentation folder has the same name
 *   new-slide <presentation-dir> <name> --template <folder> --project <project> [options]
 *   new-mermaid-slide <presentation-dir> <name> --source <file.mmd> --groups <groups.json>
 *   delete-slide <presentation-dir> <name>    remove a slide you made (its files and its place in the order)
 *   new-custom-slide <presentation-dir> <name> --project <project> --spec <slide.json>   build a slide from props and steps you write
 *   kit <project>                             print the diagram kit: node kinds, tones, icons, edge types, the spec format
 *   title-init <project>                      write the title-slide templates (title-slide-dark, title-slide-light) into <project>/templates/ (the first slide of every presentation)
 *   suggest-walkthrough <story-file> --scene <n> --title ".." --description ".." [--objective ".."]... [--reference ".."]...   add a walkthrough the instructor must accept
 *   walkthrough-init <project>                write the walkthrough-slide templates (walkthrough-slide-dark, walkthrough-slide-light) into <project>/templates/
 *   kit-init <project>                        write the default kit into <project>/diagram-kit/ and the default diagram templates into <project>/templates/ so they can be edited
 *   suggest <project> --type icon|tone|edge-type|feature --name <n> --reason "..." [--svg f.svg] [--color #rrggbb] [--width n] [--dash 8,6] [--description "..."] [--slide name]
 *                                             file a suggestion for the kit (the AI never edits the kit); a person accepts or declines it
 *   suggestions <project> [--status pending]  list the kit suggestions and what was decided
 *   accept <project> <id> [--note "..."]      accept a suggestion: it becomes part of the project's kit (a person runs this, not the AI)
 *   decline <project> <id> [--note "..."]     decline it; the same suggestion is not accepted again
 *   diagram-svg --project <project> --spec <diagram.json> --out <file.svg>   draw just the flow (no title or background)
 *   add-title <presentation-dir> <slide> --title <headline> [--color #rrggbb]   give a Mermaid slide the default title (always visible, above the diagram)
 *   new-pattern-slide <presentation-dir> <name> --project <project> --spec <pattern.json> [--template f] [--palette id]   a visual slide from a few words: hero, journey, bignumber, beforeafter, chat, checklist (picture and motion built in)
 *   new-scene-slide <presentation-dir> <name> --project <project> --spec <scene.json> [--template <folder>] [--title t] [--dry-run]   an animated scene in a template (default scene-dark: pinned white title on dark; scene-light)
 *   new-diagram-slide <presentation-dir> <name> --project <project> --spec <diagram.json> [--template <folder>] [--title t] [--palette id]   the flow placed in a template (default diagram-dark: white title on dark; diagram-light: black on light)
 *   effects <presentation-dir> <slide>         list the slide's steps, its props, and the effects each step has
 *   palettes [project] [--palette id]   list the colour palettes and print one (tones, roles, tokens); a slide uses --palette on new-diagram-slide, new-custom-slide or new-scene-slide
 *   set-footnote <presentation-dir> <slide> --footnote <id|@N>="one line" [--footnote ...]   the one line shown at the bottom while a step is current (kit specs take "footnote" on a step)
 *   add-effect <presentation-dir> <slide> --step <id|@N|name> --type <effect> --target <prop id | element key>[,more targets] [--timing with|after] [--delay s] [--duration s] [--trigger auto|click] [--dx n] [--dy n] [--text t] [--color #rrggbb] [--scale n] [--from n] [--to n] [--decimals n] [--dir left|right|top|bottom] [--px 0..1] [--py 0..1] [--form ring|box|check|cross|marker|underline] [--via "x,y;x,y"] [--stagger s] [--ease smooth|linear|snap|spring] [--pen true|false]   add any of the 24 effects to a step of any slide
 *   swap <presentation-dir> <slide> --step <id|@N|name> --from <prop id> --to <prop id> [--duration s] [--keep-position]   one prop crossfades into another in the same place
 *   cover <presentation-dir> <slide> --step <id|@N|name> --x n --y n --w n --h n [--color #rrggbb] [--how slide|fade] [--dir right|left|top|bottom] [--id name]   a panel hides a region and goes away on the next click
 *   remove-effect <presentation-dir> <slide> --step <id|@N|name> --id <effect id>   take an effect off a step
 *   set-transition <presentation-dir> <slide> --effect morph|none [--seconds n]   how a slide comes in from the one before it: morph glides what both slides share and fades the rest (the presenter can switch transitions off)
 *   check-templates <project>                 check every template.yaml (images, steps, extensions)
 *   mermaid-elements <file.mmd>               render a flowchart and list every element key (nodes, arrows, subgraphs)
 *   validate <path>                           check a project, section, presentation or slide
 *   outline <presentation-dir>                print the slides, steps and narration
 *   preview <presentation-dir> [slide] [--step n|all] [--out dir]   draw every step of a slide as a PNG (1600x900) with the app's own code, then run the lint; the files are written outside the project
 *   lint <presentation-dir> [slide]           measure each step on screen and report overlapping cards, arrows through cards, text out of its box, things past the slide edge (exit 1 when there are any)
 *
 * new-slide options (repeatable):
 *   --text   id="new text"        replace the text of a text element (an empty value, id=, removes the element)
 *   --image  id=<image>           put a library image (project-relative path, e.g. general-icons/gear.png) or a file in an image element
 *   --notes  step="narration"     set a step's narration (step is its id, or @N for the Nth step, counting from 1)
 *   --name   step="Step name"     rename a step
 *   --extend id=N                 add N units of an extension (more stages, rows, steps)
 *   --tags   a,b,c                keywords for search
 *   --dry-run                     show the finished slide (step numbers, element ids) without writing anything
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The repository root, when this file runs from `skills/tools/` inside it; in an installed copy there is none. */
const REPO = exists0(path.join(HERE, "..", "..", "src", "model", "presentation.ts")) ? path.resolve(HERE, "..", "..") : null;
function exists0(p) { try { return fs.existsSync(p); } catch { return false; } }
const args = process.argv.slice(2);
const cmd = args.shift();

let vite;
/**
 * The app's own code. A bundled copy (`globalThis.__DP_MODULES__`, set by `bundle-entry.ts`) is used when there is one; run from the
 * repository, the modules are loaded through Vite's SSR loader instead. `rel` is like `model/presentation` or `diagram/stripComments`.
 */
async function load(rel) {
  const bundled = globalThis.__DP_MODULES__;
  if (bundled) return bundled[rel];
  if (!vite) {
    const { createServer } = await import(path.join(REPO, "node_modules/vite/dist/node/index.js"));
    vite = await createServer({ root: REPO, configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  }
  return vite.ssrLoadModule(`/src/${rel}.ts`);
}
const model = (file) => load(`model/${file}`);

/** Playwright, from the repository, or from the project the tool is run in, or from where the tool is installed. */
async function loadPlaywright() {
  const { createRequire } = await import("node:module");
  const roots = [REPO && path.join(REPO, "package.json"), path.join(process.cwd(), "package.json"), path.join(HERE, "package.json")].filter(Boolean);
  for (const r of roots) {
    try { return createRequire(r)("playwright"); } catch { /* try the next place */ }
  }
  throw new Error("This needs Playwright and its Chromium, which were not found. Install them once: npm i -D playwright && npx playwright install chromium (in the project folder).");
}

/** The Mermaid build the app uses, next to the tool when installed (`vendor/`), or in the repository's node_modules. */
function mermaidScript() {
  const found = [path.join(HERE, "vendor", "mermaid.min.js"), REPO && path.join(REPO, "node_modules/mermaid/dist/mermaid.min.js")].filter(Boolean).find((f) => fs.existsSync(f));
  if (!found) throw new Error("mermaid.min.js was not found next to the tool (vendor/mermaid.min.js). Install the AI skills again from the app.");
  return found;
}
let previewServer;
const done = async (code = 0) => { if (vite) await vite.close(); if (previewServer) await previewServer.close(); process.exit(code); };
const die = (msg) => { console.error(`error: ${msg}`); return done(1); };

// ---- small helpers ----
const exists = (p) => fs.existsSync(p);
const isDir = (p) => exists(p) && fs.statSync(p).isDirectory();
const read = (p) => fs.readFileSync(p, "utf8");
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
const subdirs = (p) => (isDir(p) ? fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name).sort() : []);

/** Splits `--key value` pairs; repeatable keys collect into arrays. */
/** The presentation's diagram style name from its presentation.yaml, if any. */
function presentationStyle(pdir) {
  const f = path.join(pdir, "presentation.yaml");
  return exists(f) ? /^style:\s*"?([\w-]+)"?\s*$/m.exec(read(f))?.[1] : undefined;
}
function options(list) {
  const pos = [], opt = {};
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith("--")) (opt[list[i].slice(2)] ??= []).push(list[++i]);
    else pos.push(list[i]);
  }
  return { pos, opt };
}
const pair = (s, flag) => {
  const i = s.indexOf("=");
  if (i < 1) throw new Error(`${flag} needs id=value, got "${s}"`);
  return [s.slice(0, i), s.slice(i + 1)];
};

function templateFolders(project) {
  const root = path.join(project, "templates");
  const out = [];
  for (const name of subdirs(root)) {
    if (exists(path.join(root, name, "template.yaml"))) out.push(name);
    else for (const k of subdirs(path.join(root, name))) if (exists(path.join(root, name, k, "template.yaml"))) out.push(`${name}/${k}`);
  }
  return out;
}

async function loadTemplate(project, folder) {
  const T = await model("template");
  const file = path.join(project, "templates", folder, "template.yaml");
  if (!exists(file)) throw new Error(`No template "${folder}". Run: templates ${project}`);
  return T.parseTemplate(read(file), folder.split("/").pop());
}

function imageDims(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf.length > 10 && buf.toString("latin1", 0, 3) === "GIF") return [buf.readUInt16LE(6), buf.readUInt16LE(8)];
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i + 9 < buf.length; ) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") {
    const k = buf.toString("latin1", 12, 16);
    if (k === "VP8X") return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
    if (k === "VP8L") { const b = buf.readUInt32LE(21); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1]; }
    if (k === "VP8 ") return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  }
  return null;
}

/** An SVG as a 512px-wide PNG, drawn by headless Chromium (the app converts SVGs the same way when you insert one). */
async function svgToPng(svgText) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const b64 = await page.evaluate(async (svg) => {
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("The SVG could not be drawn.")); img.src = url; });
      const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512;
      const scale = 512 / Math.max(w0, h0);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w0 * scale)); c.height = Math.max(1, Math.round(h0 * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/png").split(",")[1];
    }, svgText);
    return Buffer.from(b64, "base64");
  } finally { await browser.close(); }
}

/** The shared image library: every picture with its description and tags. */
async function loadLibrary(project) {
  const I = await model("images");
  const P = await model("project");
  const pyaml = exists(path.join(project, "project.yaml")) ? read(path.join(project, "project.yaml")) : null;
  const imagesDir = path.join(project, P.parseProjectYaml(pyaml, "").images || "images");
  if (!isDir(imagesDir)) throw new Error(`No image folder at ${imagesDir}.`);
  const root = I.parseImageRoot(exists(path.join(imagesDir, "images.yaml")) ? read(path.join(imagesDir, "images.yaml")) : null);
  const entries = [];
  for (const folder of subdirs(imagesDir)) {
    const dir = path.join(imagesDir, folder);
    const meta = I.parseImageFolder(exists(path.join(dir, "images.yaml")) ? read(path.join(dir, "images.yaml")) : null);
    for (const file of fs.readdirSync(dir).filter((f) => I.isImageFile(f)).sort()) {
      const m = meta[file] ?? { description: "", tags: [] };
      entries.push({ rel: `${path.relative(project, dir)}/${file}`, folder, file, description: m.description, tags: I.effectiveTags(root, m.tags) });
    }
  }
  return { root, entries, imagesDir };
}

/** Entries matching every word, best first (tag, then file name, then tag part, then description or folder). No words: all. */
function scoreImages(entries, root, q) {
  return entries.map((e) => {
    if (!q.length) return { e, s: 1 };
    let s = 0;
    for (const w of q) {
      const t = e.tags.some((x) => x.toLowerCase() === w) ? 4 : e.file.toLowerCase().includes(w) ? 3 : e.tags.some((x) => x.toLowerCase().includes(w)) ? 2 : (e.description + " " + e.folder + " " + (root.folders[e.folder] ?? "")).toLowerCase().includes(w) ? 1 : 0;
      if (!t) return { e, s: 0 };
      s += t;
    }
    return { e, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
}

/** Resolves an image argument to bytes and a slide-safe file name (png, jpg, gif, webp). */
async function takeImage(project, spec) {
  const candidates = [spec, path.join(project, spec), path.join(project, "images", spec)];
  const file = candidates.find((c) => exists(c) && fs.statSync(c).isFile());
  if (!file) throw new Error(`No image "${spec}". Search with: images ${project} <words>`);
  let bytes = fs.readFileSync(file), name = path.basename(file);
  if (/\.svg$/i.test(name)) { bytes = await svgToPng(bytes.toString("utf8")); name = name.replace(/\.svg$/i, ".png"); }
  if (!/^[A-Za-z0-9_-][A-Za-z0-9 _.-]{0,99}\.(png|jpe?g|gif|webp)$/i.test(name)) throw new Error(`"${name}" is not a usable file name for a slide image (png, jpg, gif or webp; letters, digits, space - _ .).`);
  const dims = imageDims(bytes);
  if (!dims) throw new Error(`"${name}" is not a png, jpeg, gif or webp image.`);
  return { name, bytes, dims };
}


/** Renders Mermaid text in headless Chromium and returns the element keys the app would build for it. */
async function mermaidElements(src) {
  const { stripComments } = await load("diagram/stripComments");
  const text = stripComments(src);
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="o"></div>');
    await page.addScriptTag({ path: mermaidScript() });
    const out = await page.evaluate(async (t) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
      const d = await mermaid.mermaidAPI.getDiagramFromText(t);
      if (!d.db.getVertices) return { error: "Only flowcharts (flowchart TD / LR) are supported." };
      await mermaid.render("chk", t);
      return {
        nodes: [...d.db.getVertices().values()].map((v) => ({ key: `n:${v.id}`, text: (v.text ?? "").replace(/<[^>]*>/g, "") })),
        edges: d.db.getEdges().map((e) => ({ key: `e:${e.id}`, from: e.start, to: e.end, text: (e.text ?? "").replace(/<[^>]*>/g, "") })),
        subgraphs: d.db.getSubGraphs().map((s) => ({ key: `s:${s.id}`, title: s.title ?? s.id, nodes: s.nodes })),
      };
    }, text).catch((e) => ({ error: String(e.message ?? e).split("\n")[0] }));
    return out;
  } finally { await browser.close(); }
}

/** Every key in the steps must exist, appear once, and every element must be in a step. Reports through `fail`. */
async function checkMermaid(src, meta, where, fail) {
  const r = await mermaidElements(src);
  if (r.error) return fail(`${where}: the diagram does not render: ${r.error}`);
  const all = new Set([...r.nodes.map((n) => n.key), ...r.edges.map((e) => e.key), ...r.subgraphs.map((s) => s.key)]);
  const seen = new Map();
  const walk = (g) => { for (const k of g.elements ?? []) { if (!all.has(k)) fail(`${where}: step "${g.name}" has "${k}", which is not in the diagram. Run mermaid-elements for the real keys.`); if (seen.has(k)) fail(`${where}: "${k}" is in both "${seen.get(k)}" and "${g.name}".`); seen.set(k, g.name); } (g.children ?? []).forEach(walk); };
  meta.groups.forEach(walk);
  const base = new Set(meta.base ?? []);
  const missing = [...all].filter((k) => !seen.has(k) && !base.has(k));
  if (missing.length) fail(`${where}: ${missing.length} element(s) are in no step, which blocks playback: ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? ", ..." : ""}`);
}

const round2 = (n) => Math.round(n * 100) / 100;
const shorten = (s, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// ---- commands ----
// ---- preview and lint (Phase 64) ----
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };

/** Draws the steps of slides in headless Chromium through `preview.html` (served by Vite from the repository) and measures them. */
async function measureSlides(pdir, only, { steps, shots } = {}) {
  if (!REPO) throw new Error("preview and lint need the app's code, so they run from the repository (node skills/tools/dp.mjs). An installed copy cannot draw slides: open the slide in the app instead.");
  const M = await model("presentation");
  const P = await model("project");
  const idx = P.PresentationIndexSchema.parse(JSON.parse(read(path.join(pdir, "presentation.json"))));
  const names = only ? [only] : idx.slides;
  for (const n of names) if (!exists(path.join(pdir, `${n}.json`))) throw new Error(`there is no slide "${n}" in ${pdir}.`);
  const { createServer } = await import(path.join(REPO, "node_modules/vite/dist/node/index.js"));
  previewServer = await createServer({ root: REPO, configFile: false, logLevel: "silent", appType: "mpa", server: { host: "127.0.0.1", port: 5290, strictPort: false, hmr: false, watch: null } });
  await previewServer.listen();
  const url = previewServer.resolvedUrls.local[0] + "preview.html";
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const out = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => !!window.dpPreview, null, { timeout: 60000 });
    for (const name of names) {
      const base = path.join(pdir, name);
      const meta = M.parseMeta(read(`${base}.json`));
      const kind = M.sourceKind(meta);
      const file = `${base}.${kind === "svg" ? "svg" : "mmd"}`;
      if (!exists(file)) throw new Error(`${name}: ${path.basename(file)} is missing.`);
      const source = read(file);
      const images = {};
      for (const p of meta.props ?? []) {
        const f = p.kind === "image" ? path.join(`${base}.assets`, p.asset) : null;
        if (f && exists(f)) images[p.asset] = `data:${MIME[path.extname(f).slice(1).toLowerCase()] ?? "application/octet-stream"};base64,${fs.readFileSync(f).toString("base64")}`;
      }
      const total = meta.groups.length;
      const want = steps === undefined ? Array.from({ length: total }, (_, i) => i + 1) : steps === "all" ? Array.from({ length: total + 1 }, (_, i) => i) : [Math.max(0, Math.min(total, Number(steps)))];
      const measured = [];
      for (const step of want) {
        let r;
        try { r = await page.evaluate((job) => window.dpPreview.render(job), { source, kind, meta, images, step }); } catch (e) { throw new Error(`${name}: step ${step} could not be drawn (${String(e.message).split("\n")[0]}).`); }
        measured.push({ step, name: step === 0 ? "(before the first step)" : r.names[step - 1] ?? `step ${step}`, units: r.units });
        if (shots) {
          fs.mkdirSync(shots, { recursive: true });
          const png = path.join(shots, `${name}-step-${step}.png`);
          await page.locator("#stage").screenshot({ path: png });
          console.log(`wrote ${png}`);
        }
      }
      out.push({ slide: name, measured });
    }
    if (errors.length) console.log(`note: the preview page reported: ${errors[0]}`);
  } finally { await browser.close(); }
  return out;
}

/** Runs the lint on measured slides, prints what it found and returns how many findings there were. */
async function reportLint(measured) {
  const L = await model("lint");
  let count = 0;
  for (const { slide, measured: steps } of measured) {
    const found = L.newFindings(L.lintSlide(steps, { w: 1600, h: 900 }));
    count += found.length;
    for (const f of found) console.log(`LINT ${slide} step ${f.step} "${f.stepName}": ${f.code}: ${f.message}`);
  }
  console.log(count ? `\n${count} lint finding(s). Fix the slide (move, shorten or rebuild it), then run it again.` : "\nLint: nothing overlaps and nothing sticks out.");
  return count;
}

const commands = {
  async templates() {
    const { pos } = options(args);
    const [project, ...words] = pos;
    if (!project) throw new Error("usage: templates <project> [words...]");
    const T = await model("template");
    const rows = [];
    for (const folder of templateFolders(project)) {
      try {
        const t = await loadTemplate(project, folder);
        rows.push({ folder, ...t, t });
      } catch (e) { console.error(`(skipped ${folder}: ${e.message})`); }
    }
    const hits = T.searchTemplates(rows, words.join(" "));
    for (const r of hits) {
      const ext = Object.entries(r.t.extend ?? {}).map(([id, x]) => `${id} (+${x.max - x.count})`).join(", ");
      console.log(`${r.folder}  [${r.type || "-"}]  ${r.title}`);
      if (r.description) console.log(`    ${r.description}`);
      for (const w of r.whenToUse) console.log(`    use when: ${w}`);
      console.log(`    canvas ${r.canvas.width}x${r.canvas.height}; ${Object.keys(r.elements).length} elements; ${Object.keys(r.groups).length} steps${ext ? `; can add: ${ext}` : ""}${T.isAnimated(r.t) ? "; animated" : ""}`);
      if (r.tags.length) console.log(`    tags: ${r.tags.join(", ")}`);
    }
    if (!hits.length) console.log("No template matches. Run without words to list all.");
  },

  async template() {
    const [project, folder] = options(args).pos;
    if (!project || !folder) throw new Error("usage: template <project> <folder>");
    const t = await loadTemplate(project, folder);
    console.log(`${t.title}  [${t.type || "-"}]  canvas ${t.canvas.width}x${t.canvas.height}, background ${t.canvas.background}`);
    if (t.description) console.log(t.description);
    t.whenToUse.forEach((w) => console.log(`use when: ${w}`));
    console.log("\nELEMENTS (id kind position/size: content)  -- a text element's wrap width is w; keep replacement text about as long as the original");
    for (const [id, e] of Object.entries(t.elements)) {
      const where = e.kind === "line" ? `line ${e.points.length / 2} points` : `at ${e.x},${e.y}${e.w ? ` ${e.w}${e.h ? `x${e.h}` : " wide"}` : ""}`;
      const what = e.kind === "text" ? `"${shorten(e.text, 90)}" (${e.fontSize}px)` : e.kind === "image" ? `${e.asset}${e.alt ? ` (${e.alt})` : ""}` : e.kind === "shape" ? `${e.form} fill ${e.fill}` : "";
      console.log(`  ${id}  ${e.kind}  ${where}  ${what}`);
    }
    console.log("\nSTEPS (each appears on its own click; elements in no step are visible from the start)");
    for (const [id, g] of Object.entries(t.groups)) {
      console.log(`  ${id}: "${g.name}"  elements: ${g.elements.join(", ")}`);
      if (g.notes) console.log(`      narration: ${shorten(g.notes, 100)}`);
      for (const [mid, m] of Object.entries(g.motion ?? {})) console.log(`      motion ${mid}: ${m.type} -> ${m.target}`);
    }
    const ext = Object.entries(t.extend ?? {});
    if (ext.length) {
      console.log("\nEXTENSIONS (new-slide --extend id=N)");
      for (const [id, x] of ext) console.log(`  ${id}: ${x.label}; has ${x.count}, up to ${x.max}; adds along ${x.axis}; copies: ${x.unit.join(", ")}`);
    }
  },

  async images() {
    const [project, ...words] = options(args).pos;
    if (!project) throw new Error("usage: images <project> [words...]");
    const { root, entries } = await loadLibrary(project);
    const q = words.map((w) => w.toLowerCase());
    const scored = scoreImages(entries, root, q);
    for (const { e } of scored.slice(0, 60)) console.log(`${e.rel}\n    ${e.description || "(no description)"}${e.tags.length ? `\n    tags: ${e.tags.join(", ")}` : ""}`);
    console.log(`\n${scored.length} match${scored.length === 1 ? "" : "es"}${scored.length > 60 ? " (first 60 shown; add words to narrow)" : ""}. Nothing fits? Draw one: new-image ${project} <name> --svg <file> --description ... --tags ...`);
    if (!q.length) { console.log("\nFolders:"); for (const [f, d] of Object.entries(root.folders)) console.log(`  ${f}: ${d}`); }
  },

  /** Adds a picture the AI drew (an SVG) to the shared library, so it can be searched and reused. Existing pictures come first: close matches stop it unless a reason is given. */
  async "new-image"() {
    const { pos, opt } = options(args);
    const [project, name] = pos;
    const svgFile = opt.svg?.[0], description = opt.description?.join(" ").trim();
    const tags = (opt.tags?.join(",") ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!project || !name || !svgFile || !description || tags.length < 2) throw new Error("usage: new-image <project> <name> --svg <file.svg> --description \"what it shows\" --tags word,word,... [--folder generated-icons] [--reason \"why no library picture fits\"]");
    const I = await model("images");
    const file = name.replace(/\.svg$/i, "") + ".svg";
    const bad = I.validateImageName(file, "file");
    if (bad) throw new Error(bad);
    const svg = read(svgFile);
    const unsafe = !/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?<svg[\s>]/i.test(svg) ? "it is not an SVG document" : /<script|<foreignObject|<iframe|\son\w+\s*=|javascript:/i.test(svg) ? "it has a script or event handler" : /(href|src)\s*=\s*["'](?!#)/i.test(svg) || /url\(\s*["']?(?!#)/i.test(svg) ? "it points to an outside file or web address" : svg.length > 200_000 ? "it is over 200 KB" : !/viewBox\s*=/i.test(svg) ? "it has no viewBox, so it cannot be scaled" : "";
    if (unsafe) throw new Error(`The SVG is refused: ${unsafe}.`);
    const { root, entries, imagesDir } = await loadLibrary(project);
    // Prefer what exists: any picture matching two or more of the tags is shown, and the AI must say why none of them fits.
    const hits = new Map();
    for (const t of tags) for (const { e } of scoreImages(entries, root, [t])) hits.set(e.rel, { e, n: (hits.get(e.rel)?.n ?? 0) + 1 });
    const close = [...hits.values()].filter((h) => h.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6);
    if (close.length && !opt.reason?.length) {
      throw new Error(`The library already has pictures that may do the job:\n${close.map(({ e }) => `  ${e.rel}  (${e.description || e.file})`).join("\n")}\nUse one of them. If none fits, say why: add --reason "<why none of these fits>".`);
    }
    const folder = opt.folder?.[0] ?? "generated-icons";
    const fbad = I.validateImageName(folder, "folder");
    if (fbad) throw new Error(fbad);
    const dir = path.join(imagesDir, folder);
    if (exists(path.join(dir, file))) throw new Error(`${path.join(folder, file)} already exists; pick another name.`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), svg);
    const metaFile = path.join(dir, "images.yaml");
    const meta = I.parseImageFolder(exists(metaFile) ? read(metaFile) : null);
    meta[file] = { description, tags };
    fs.writeFileSync(metaFile, I.serializeImageFolder(meta));
    if (!(folder in root.folders)) {
      root.folders[folder] = "Pictures drawn by the AI because the library had nothing suitable (SVG). Search here first, and prefer the other folders when one fits";
      fs.writeFileSync(path.join(imagesDir, "images.yaml"), I.serializeImageRoot(root));
    }
    console.log(`added ${path.relative(project, path.join(dir, file))}${opt.reason?.length ? `  (reason: ${opt.reason.join(" ")})` : ""}\nUse it like any library picture: "asset": "${path.relative(project, path.join(dir, file))}"`);
  },

  async "new-section"() {
    const [project, ...title] = options(args).pos;
    const P = await model("project");
    const t = title.join(" ");
    const bad = P.validateTitle(t);
    if (bad) throw new Error(bad);
    const used = subdirs(project).map(P.parseFolder).filter(Boolean).map((n) => n.nn);
    const nn = P.nextNumber(used);
    if (nn === null) throw new Error("All 99 section numbers are used.");
    const folder = P.folderName(nn, t);
    fs.mkdirSync(path.join(project, folder));
    fs.writeFileSync(path.join(project, folder, "section.md"), P.serializeSectionMd({ title: t.trim(), description: "", notes: "", tags: [] }));
    console.log(path.join(project, folder));
  },

  async "new-story"() {
    const [section, ...title] = options(args).pos;
    const P = await model("project");
    const t = title.join(" ");
    const bad = P.validateTitle(t);
    if (bad) throw new Error(bad);
    const tpl = [path.join(HERE, "..", "story-to-slides", "story-template.md"), path.join(HERE, "..", "skills", "story-to-slides", "story-template.md")].find(exists);
    if (!tpl) throw new Error("The story template (story-to-slides/story-template.md) was not found.");
    const stories = isDir(section) ? fs.readdirSync(section).filter((f) => f.endsWith(".story.md")).map((f) => f.slice(0, -".story.md".length)) : [];
    const used = [...subdirs(section), ...stories].map(P.parseFolder).filter(Boolean).map((n) => n.nn);
    const nn = P.nextNumber(used);
    if (nn === null) throw new Error("All 99 numbers are used in this section.");
    const name = P.folderName(nn, t);
    const text = read(tpl)
      .replace(/(# Title\n)[^\n]*/, `$1${t.trim()}`)
      .replace(/(# Prefix\n)[^\n]*/, `$1${String(nn).padStart(2, "0")}`)
      .replace(/(# Name\n)[^\n]*/, `$1${name}`);
    const file = path.join(section, `${name}.story.md`);
    fs.writeFileSync(file, text);
    console.log(`${file}\nIts presentation goes in ${path.join(section, name)}/ (dp new-presentation ${section} --story ${file}).`);
  },

  async "new-presentation"() {
    const { pos, opt } = options(args);
    const [section, ...title] = pos;
    const P = await model("project");
    if (opt.story?.length) {
      const base = path.basename(opt.story[0]);
      if (!base.endsWith(".story.md")) throw new Error("A story file is named <name>.story.md.");
      const folder = base.slice(0, -".story.md".length);
      if (!P.parseFolder(folder)) throw new Error(`"${folder}" is not NN-name (two digits, a dash, a name).`);
      if (exists(path.join(section, folder))) throw new Error(`${path.join(section, folder)} already exists.`);
      fs.mkdirSync(path.join(section, folder));
      writeJson(path.join(section, folder, "presentation.json"), { formatVersion: 1, slides: [] });
      console.log(path.join(section, folder));
      return;
    }
    const t = title.join(" ");
    const bad = P.validateTitle(t);
    if (bad) throw new Error(bad);
    const used = subdirs(section).map(P.parseFolder).filter(Boolean).map((n) => n.nn);
    const nn = P.nextNumber(used);
    if (nn === null) throw new Error("All 99 presentation numbers are used.");
    const folder = P.folderName(nn, t);
    fs.mkdirSync(path.join(section, folder));
    writeJson(path.join(section, folder, "presentation.json"), { formatVersion: 1, slides: [] });
    console.log(path.join(section, folder));
  },

  async "new-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const project = opt.project?.[0], folder = opt.template?.[0];
    if (!pdir || !name || !project || !folder) throw new Error("usage: new-slide <presentation-dir> <name> --template <folder> --project <project> [--text id=..] [--image id=..] [--notes step=..] [--extend id=N]");
    const T = await model("template");
    const M = await model("presentation");
    const X = await model("extend");
    const P = await model("project");
    const bad = M.validateName(name) ?? (name === P.RESERVED_SLIDE ? `"${name}" is reserved.` : null);
    if (bad) throw new Error(bad);
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (index.slides.some((s) => s.toLowerCase() === name.toLowerCase()) || exists(path.join(pdir, `${name}.json`))) throw new Error(`A slide named "${name}" already exists here.`);

    const t = await loadTemplate(project, folder);
    let meta = { ...M.emptySvgMeta(), defaultRevealMode: "animated", ...T.templateToMeta(t), template: { name: folder }, ...(t.type === "walkthrough" ? { walkthrough: true } : {}) };
    let svg = T.templateSvg(t);

    for (const spec of opt.extend ?? []) {
      const [id, n] = pair(spec, "--extend");
      const ext = t.extend?.[id];
      if (!ext) throw new Error(`The template has no extension "${id}". It has: ${Object.keys(t.extend ?? {}).join(", ") || "none"}.`);
      for (let i = 0; i < Number(n); i++) {
        const r = X.extendSlide(meta, id, ext);
        if ("error" in r) throw new Error(`--extend ${id}: ${r.error}`);
        meta = r.meta;
        if (r.grow) svg = X.growSvg(svg, r.grow.axis, r.grow.by);
      }
    }

    const props = meta.props ?? [];
    const byId = new Map(props.map((p) => [p.id, p]));
    const empty = new Set();
    for (const s of opt.text ?? []) {
      const [id, v] = pair(s, "--text");
      const p = byId.get(id);
      if (!p || p.kind !== "text") throw new Error(`--text: "${id}" is not a text element. Text elements: ${props.filter((x) => x.kind === "text").map((x) => x.id).join(", ")}`);
      p.text = v;
      if (v === "") empty.add(id); // an empty text removes the element (an unused learning objective, a spare reference)
    }
    if (empty.size) {
      meta.props = props.filter((p) => !empty.has(p.id));
      props.splice(0, props.length, ...meta.props);
      const strip = (g) => { g.props = (g.props ?? []).filter((x) => !empty.has(x)); (g.groups ?? []).forEach(strip); };
      meta.groups.forEach(strip);
    }
    const assets = new Map(); // slide asset name -> bytes
    // the template's own images come along (they live in the template folder)
    for (const p of props) {
      if (p.kind !== "image") continue;
      const src = path.join(project, "templates", folder, p.asset);
      if (!exists(src)) throw new Error(`The template's image "${p.asset}" is missing.`);
      assets.set(p.asset, fs.readFileSync(src));
    }
    for (const s of opt.image ?? []) {
      const [id, spec] = pair(s, "--image");
      const p = byId.get(id);
      if (!p || p.kind !== "image") throw new Error(`--image: "${id}" is not an image element. Image elements: ${props.filter((x) => x.kind === "image").map((x) => x.id).join(", ")}`);
      const img = await takeImage(project, spec);
      let file = img.name, k = 1;
      while (assets.has(file) && !Buffer.from(assets.get(file)).equals(img.bytes)) file = img.name.replace(/(\.[^.]+)$/, `-${++k}$1`);
      assets.set(file, img.bytes);
      // fit the picture inside the element's box, centred, without distorting it
      const [bw, bh] = [p.w, p.h], [iw, ih] = img.dims, scale = Math.min(bw / iw, bh / ih);
      const [w, h] = [round2(iw * scale), round2(ih * scale)];
      p.x = round2(p.x + (bw - w) / 2); p.y = round2(p.y + (bh - h) / 2); p.w = w; p.h = h; p.asset = file;
    }
    // drop template images that a replacement made unused
    const used = new Set(props.filter((p) => p.kind === "image").map((p) => p.asset));
    for (const a of [...assets.keys()]) if (!used.has(a)) assets.delete(a);

    const groups = new Map(meta.groups.map((g) => [g.id, g]));
    const stepOf = (flag, id) => {
      const g = id.startsWith("@") ? meta.groups[Number(id.slice(1)) - 1] : groups.get(id);
      if (!g) throw new Error(`${flag}: no step "${id}". Steps: ${meta.groups.map((x, i) => `@${i + 1}=${x.id}`).join(", ")}`);
      return g;
    };
    for (const s of opt.notes ?? []) { const [id, v] = pair(s, "--notes"); stepOf("--notes", id).notes = v; }
    for (const s of opt.name ?? []) { const [id, v] = pair(s, "--name"); stepOf("--name", id).name = v; }
    if (opt.tags?.[0]) meta.tags = opt.tags[0].split(",").map((x) => x.trim()).filter(Boolean);

    meta = M.MetaSchema.parse(meta);
    if (opt["dry-run"]) { console.log("dry run: nothing written. The slide would be:"); printSlide(meta); return; }
    fs.writeFileSync(path.join(pdir, `${name}.svg`), svg);
    if (assets.size) {
      fs.mkdirSync(path.join(pdir, `${name}.assets`), { recursive: true });
      for (const [f, b] of assets) fs.writeFileSync(path.join(pdir, `${name}.assets`, f), b);
    }
    writeJson(path.join(pdir, `${name}.json`), meta);
    writeJson(indexFile, { ...index, slides: [...index.slides, name] });
    console.log(`created ${path.join(pdir, name)}.{svg,json}${assets.size ? ` and ${assets.size} image(s)` : ""}`);
    printSlide(meta);
  },

  async "new-mermaid-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const srcFile = opt.source?.[0], groupsFile = opt.groups?.[0];
    if (!pdir || !name || !srcFile) throw new Error("usage: new-mermaid-slide <presentation-dir> <name> --source <file.mmd> [--groups <groups.json>] [--title <headline>] [--color #rrggbb]");
    const M = await model("presentation");
    const P = await model("project");
    const bad = M.validateName(name) ?? (name === P.RESERVED_SLIDE ? `"${name}" is reserved.` : null);
    if (bad) throw new Error(bad);
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (index.slides.some((s) => s.toLowerCase() === name.toLowerCase())) throw new Error(`A slide named "${name}" already exists here.`);
    const raw = groupsFile ? JSON.parse(read(groupsFile)) : { groups: [] };
    const meta = M.MetaSchema.parse({ ...M.emptyMeta(), ...raw, formatVersion: 1, diagramType: "flowchart", groups: raw.groups ?? [], references: raw.references ?? [] });
    await checkMermaid(read(srcFile), meta, name, (m) => { throw new Error(m); });
    const K = await load("model/kit/index");
    const titled = opt.title?.[0] ? K.withTitle(meta, opt.title[0], { color: opt.color?.[0], dark: K.isDarkStyle(opt.style?.[0] ?? meta.style ?? presentationStyle(pdir)) }) : meta;
    fs.copyFileSync(srcFile, path.join(pdir, `${name}.mmd`));
    writeJson(path.join(pdir, `${name}.json`), titled);
    writeJson(indexFile, { ...index, slides: [...index.slides, name] });
    console.log(`created ${path.join(pdir, name)}.{mmd,json}; every element is in exactly one step.`);
  },

  async "add-title"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const title = opt.title?.[0];
    if (!pdir || !name || !title) throw new Error("usage: add-title <presentation-dir> <slide> --title <headline> [--color #rrggbb]");
    const M = await model("presentation");
    const K = await load("model/kit/index");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    const meta = M.MetaSchema.parse(JSON.parse(read(file)));
    const next = K.withTitle(meta, title, { color: opt.color?.[0], dark: K.isDarkStyle(meta.style ?? presentationStyle(pdir)) });
    writeJson(file, M.MetaSchema.parse(next));
    console.log(`set the title of ${name}: "${title}" (always visible, above the diagram)`);
  },

  async "effects"() {
    const [pdir, name] = options(args).pos;
    if (!pdir || !name) throw new Error("usage: effects <presentation-dir> <slide>");
    const M = await model("presentation");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    const meta = M.MetaSchema.parse(JSON.parse(read(file)));
    console.log(`props: ${(meta.props ?? []).map((p) => `${p.id} (${p.kind})`).join(", ") || "none"}`);
    const walk = (g, depth, label) => {
      console.log(`${"  ".repeat(depth)}step ${label} "${g.name}"`);
      for (const e of g.effects ?? []) console.log(`${"  ".repeat(depth + 1)}effect ${e.id}: ${e.type} ${e.target} (${e.timing}, delay ${e.delay}, ${e.duration}s)`);
      (g.children ?? []).forEach((c) => walk(c, depth + 1, c.id));
    };
    meta.groups.forEach((g, i) => walk(g, 0, `@${i + 1} id=${g.id}`));
  },

  async "add-effect"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const one = (k) => opt[k]?.[0];
    const targets = (opt.target ?? []).flatMap((t) => t.split(",")).map((t) => t.trim()).filter(Boolean);
    if (!pdir || !name || !one("step") || !one("type") || !targets.length) throw new Error("usage: add-effect <presentation-dir> <slide> --step <id|@N|name> --type <effect> --target <prop id | element key>[,<more>] [--stagger s] [--timing ...] (see the command list)");
    const M = await model("presentation");
    const F = await model("effects");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    let meta = M.MetaSchema.parse(JSON.parse(read(file)));
    if (!F.EFFECT_TYPES.includes(one("type"))) throw new Error(`"${one("type")}" is not an effect. The effects are: ${F.EFFECT_TYPES.join(", ")}.`);
    if (targets.length > 1 && one("id")) throw new Error("--id names one effect; with several targets the ids are made for you.");
    const flat = [];
    const walk = (g) => { flat.push(g); (g.children ?? []).forEach(walk); };
    meta.groups.forEach(walk);
    const key = one("step");
    const node = key.startsWith("@") ? meta.groups[Number(key.slice(1)) - 1] : flat.find((g) => g.id === key) ?? flat.find((g) => g.name.toLowerCase() === key.toLowerCase());
    if (!node) throw new Error(`No step "${key}" in ${name}. Run: effects ${pdir} ${name}`);
    const num = (k) => { if (one(k) === undefined) return {}; const v = Number(one(k)); if (!Number.isFinite(v)) throw new Error(`--${k} needs a number, got "${one(k)}".`); return { [k]: v }; };
    const stagger = one("stagger") === undefined ? 0 : Number(one("stagger"));
    if (!Number.isFinite(stagger) || stagger < 0) throw new Error(`--stagger needs seconds, got "${one("stagger")}".`);
    const via = one("via") ? one("via").split(";").map((p) => p.split(",").map(Number)) : undefined;
    if (via && via.some((p) => p.length !== 2 || p.some((n) => !Number.isFinite(n)))) throw new Error('--via needs points like "100,-60;200,40" (offsets from where the prop starts).');
    const keys = new Set(flat.flatMap((g) => g.elements ?? []));
    const ids = [];
    targets.forEach((target, k) => {
      const count = flat.reduce((n, g) => n + (g.effects?.length ?? 0), 0) + k;
      const raw = {
        id: one("id") ?? `e${count + 1}-${one("type")}`,
        type: one("type"), target,
        ...(one("timing") ? { timing: one("timing") } : {}), ...num("delay"), ...num("duration"),
        ...(one("trigger") ? { trigger: one("trigger") } : {}),
        ...num("dx"), ...num("dy"), ...num("scale"), ...num("from"), ...num("to"), ...num("decimals"), ...num("px"), ...num("py"),
        ...(one("dir") ? { dir: one("dir") } : {}), ...(one("form") ? { form: one("form") } : {}), ...(via ? { via } : {}),
        ...(one("text") !== undefined ? { text: one("text") } : {}), ...(one("color") ? { color: one("color") } : {}), ...(one("ease") ? { ease: one("ease") } : {}),
        ...(one("pen") === "false" ? { showPen: false } : {}),
      };
      if (stagger) raw.delay = Math.round(((raw.delay ?? 0) + k * stagger) * 1000) / 1000;
      if (meta.groups.flatMap(function all(g) { return [g, ...(g.children ?? []).flatMap(all)]; }).some((g) => (g.effects ?? []).some((e) => e.id === raw.id))) throw new Error(`An effect called "${raw.id}" already exists on this slide; pass --id with another name.`);
      const parsed = F.EffectSchema.safeParse(raw);
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".") || "effect"}: ${i.message}`).join("\n"));
      const effect = parsed.data;
      const cur = [];
      const w2 = (g) => { cur.push(g); (g.children ?? []).forEach(w2); };
      meta.groups.forEach(w2);
      if ((cur.find((g) => g.id === node.id)?.effects?.length ?? 0) >= F.MAX_EFFECTS_PER_GROUP) throw new Error(`A step holds at most ${F.MAX_EFFECTS_PER_GROUP} effects.`);
      meta = M.addEffect(meta, node.id, effect);
      const problems = F.effectProblems(meta, keys).filter((p) => p.effectId === effect.id);
      if (problems.length) throw new Error(`${target}: ${problems.map((p) => p.message).join(" ")} Run: effects ${pdir} ${name}`);
      ids.push(effect);
    });
    writeJson(file, M.MetaSchema.parse(meta));
    for (const effect of ids) console.log(`added ${effect.id}: ${effect.type} on ${effect.target} to step "${node.name}" of ${name}${effect.delay ? ` (starts ${effect.delay}s in)` : ""}`);
  },

  async "swap"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const one = (k) => opt[k]?.[0];
    if (!pdir || !name || !one("step") || !one("from") || !one("to")) throw new Error("usage: swap <presentation-dir> <slide> --step <id|@N|name> --from <prop id> --to <prop id> [--duration s] [--keep-position]");
    const M = await model("presentation");
    const F = await model("effects");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    let meta = M.MetaSchema.parse(JSON.parse(read(file)));
    const flat = [];
    const walk = (g) => { flat.push(g); (g.children ?? []).forEach(walk); };
    meta.groups.forEach(walk);
    const key = one("step");
    const node = key.startsWith("@") ? meta.groups[Number(key.slice(1)) - 1] : flat.find((g) => g.id === key) ?? flat.find((g) => g.name.toLowerCase() === key.toLowerCase());
    if (!node) throw new Error(`No step "${key}" in ${name}. Run: effects ${pdir} ${name}`);
    const a = (meta.props ?? []).find((p) => p.id === one("from")), b = (meta.props ?? []).find((p) => p.id === one("to"));
    if (!a) throw new Error(`No prop "${one("from")}" in ${name}.`);
    if (!b) throw new Error(`No prop "${one("to")}" in ${name}.`);
    if (flat.some((g) => (g.props ?? []).includes(b.id))) throw new Error(`"${b.id}" already belongs to a step, so it would appear with that step. Use a prop that belongs to no step: the swap shows it.`);
    if (flat.some((g) => (g.effects ?? []).some((e) => e.target === b.id && ["type", "pop", "show", "draw", "slide"].includes(e.type)))) throw new Error(`"${b.id}" already has an effect that makes it appear.`);
    // the new prop takes the old one's place (centred on it when both have a size), unless asked to stay where it is
    if (!one("keep-position")) {
      const dx = "w" in a && "w" in b ? (a.w - b.w) / 2 : 0, dy = "h" in a && "h" in b ? (a.h - b.h) / 2 : 0;
      meta = M.updateProp(meta, b.id, { x: a.x + dx, y: a.y + dy });
    }
    const duration = one("duration") === undefined ? 0.6 : Number(one("duration"));
    const n = flat.reduce((c, g) => c + (g.effects?.length ?? 0), 0);
    for (const [i, e] of [{ type: "hide", target: a.id }, { type: "show", target: b.id }].entries()) {
      const parsed = F.EffectSchema.parse({ id: `swap${n + i + 1}-${e.type}`, ...e, duration });
      meta = M.addEffect(meta, node.id, parsed);
    }
    const problems = F.effectProblems(meta, new Set(flat.flatMap((g) => g.elements ?? [])));
    if (problems.length) throw new Error(problems.map((p) => p.message).join(" "));
    writeJson(file, M.MetaSchema.parse(meta));
    console.log(`step "${node.name}" of ${name} now swaps ${a.id} for ${b.id} (crossfade, ${duration}s)`);
  },

  async "cover"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const one = (k) => opt[k]?.[0];
    const need = ["step", "x", "y", "w", "h"];
    if (!pdir || !name || need.some((k) => one(k) === undefined)) throw new Error("usage: cover <presentation-dir> <slide> --step <id|@N|name> --x n --y n --w n --h n [--color #rrggbb] [--how slide|fade] [--dir right|left|top|bottom] [--id name]");
    const M = await model("presentation");
    const F = await model("effects");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    let meta = M.MetaSchema.parse(JSON.parse(read(file)));
    const flat = [];
    const walk = (g) => { flat.push(g); (g.children ?? []).forEach(walk); };
    meta.groups.forEach(walk);
    const key = one("step");
    const node = key.startsWith("@") ? meta.groups[Number(key.slice(1)) - 1] : flat.find((g) => g.id === key) ?? flat.find((g) => g.name.toLowerCase() === key.toLowerCase());
    if (!node) throw new Error(`No step "${key}" in ${name}. Run: effects ${pdir} ${name}`);
    const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => { const v = Number(one(k)); if (!Number.isFinite(v)) throw new Error(`--${k} needs a number, got "${one(k)}".`); return v; });
    const how = one("how") ?? "slide", dir = one("dir") ?? "right";
    if (!["slide", "fade"].includes(how)) throw new Error('--how is "slide" or "fade".');
    if (!F.DIRECTIONS.includes(dir)) throw new Error(`--dir is one of ${F.DIRECTIONS.join(", ")}.`);
    const id = one("id") ?? `cover-${(meta.props ?? []).filter((p) => p.id.startsWith("cover-")).length + 1}`;
    const prop = F.PropSchema.parse({ id, kind: "shape", form: "rect", x, y, w, h, fill: one("color") ?? "#1e293b", radius: 12 });
    meta = M.addProp(meta, prop);
    if (!(meta.props ?? []).some((p) => p.id === id)) throw new Error(`A prop called "${id}" already exists; pass --id with another name.`);
    meta = { ...meta, groups: meta.groups.map(function put(g) { return g.id === node.id ? { ...g, props: [...(g.props ?? []), id] } : { ...g, ...(g.children ? { children: g.children.map(put) } : {}) }; }) };
    // it goes away on the next click: it slides off the side it names (clear of the region), or fades
    const far = (dir === "left" || dir === "right" ? w : h) + 60;
    const move = dir === "right" ? { dx: far } : dir === "left" ? { dx: -far } : dir === "top" ? { dy: -far } : { dy: far };
    const n = flat.reduce((c, g) => c + (g.effects?.length ?? 0), 0);
    meta = M.addEffect(meta, node.id, F.EffectSchema.parse(how === "fade" ? { id: `uncover${n + 1}`, type: "hide", target: id, trigger: "click", duration: 0.5 } : { id: `uncover${n + 1}`, type: "move", target: id, trigger: "click", duration: 0.6, to: 0, ...move }));
    writeJson(file, M.MetaSchema.parse(meta));
    console.log(`step "${node.name}" of ${name} now covers (${x}, ${y}, ${w}x${h}) with ${id}; it ${how === "fade" ? "fades" : `slides ${dir}`} away on the next click`);
  },

  async "remove-effect"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    if (!pdir || !name || !opt.step?.[0] || !opt.id?.[0]) throw new Error("usage: remove-effect <presentation-dir> <slide> --step <id|@N|name> --id <effect id>");
    const M = await model("presentation");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    const meta = M.MetaSchema.parse(JSON.parse(read(file)));
    const flat = [];
    const walk = (g) => { flat.push(g); (g.children ?? []).forEach(walk); };
    meta.groups.forEach(walk);
    const key = opt.step[0];
    const node = key.startsWith("@") ? meta.groups[Number(key.slice(1)) - 1] : flat.find((g) => g.id === key) ?? flat.find((g) => g.name.toLowerCase() === key.toLowerCase());
    if (!node) throw new Error(`No step "${key}" in ${name}.`);
    if (!(node.effects ?? []).some((e) => e.id === opt.id[0])) throw new Error(`Step "${node.name}" has no effect "${opt.id[0]}". Run: effects ${pdir} ${name}`);
    writeJson(file, M.MetaSchema.parse(M.removeEffect(meta, node.id, opt.id[0])));
    console.log(`removed ${opt.id[0]} from step "${node.name}" of ${name}`);
  },

  async "set-transition"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const all = opt.all?.[0] === "true" || opt.all?.[0] === "yes";
    const effect = opt.effect?.[0];
    if (!pdir || (!name && !all) || !effect) throw new Error("usage: set-transition <presentation-dir> <slide> --effect morph|none [--seconds n]   (or --all true for every slide after the first)");
    const M = await model("presentation");
    const P = await model("project");
    if (!M.SLIDE_TRANSITIONS.includes(effect)) throw new Error(`--effect is ${M.SLIDE_TRANSITIONS.join(" or ")}, got "${effect}".`);
    const seconds = opt.seconds?.[0] === undefined ? undefined : Number(opt.seconds[0]);
    if (seconds !== undefined && !(seconds >= 0.2 && seconds <= 3)) throw new Error("--seconds is between 0.2 and 3.");
    const idx = P.PresentationIndexSchema.parse(JSON.parse(read(path.join(pdir, "presentation.json"))));
    const names = all ? idx.slides.slice(1) : [name];
    for (const n of names) {
      const file = path.join(pdir, `${n}.json`);
      if (!exists(file)) throw new Error(`No slide ${n} in ${pdir}.`);
      const meta = M.MetaSchema.parse(JSON.parse(read(file)));
      if (effect === "none") delete meta.transition;
      else meta.transition = seconds === undefined ? { effect } : { effect, seconds };
      writeJson(file, M.MetaSchema.parse(meta));
      console.log(effect === "none" ? `${n}: opens with a cut` : `${n}: morphs in from the slide before it (${seconds ?? M.DEFAULT_MORPH_SECONDS} s)`);
      if (effect === "morph" && idx.slides.indexOf(n) === 0) console.log(`note: ${n} is the first slide, so there is nothing to morph from.`);
    }
  },

  async "set-footnote"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    if (!pdir || !name || !(opt.footnote ?? []).length) throw new Error('usage: set-footnote <presentation-dir> <slide> --footnote <id|@N>="one line" [--footnote ...]   (an empty text removes it)');
    const M = await model("presentation");
    const file = path.join(pdir, `${name}.json`);
    if (!exists(file)) throw new Error(`No slide ${name} in ${pdir}.`);
    let meta = M.MetaSchema.parse(JSON.parse(read(file)));
    for (const s of opt.footnote) {
      const i = s.indexOf("=");
      if (i < 1) throw new Error(`--footnote wants step="text", got "${s}".`);
      const id = s.slice(0, i), text = s.slice(i + 1);
      const g = id.startsWith("@") ? meta.groups[Number(id.slice(1)) - 1] : meta.groups.find((x) => x.id === id);
      if (!g) throw new Error(`--footnote: no step "${id}". Steps: ${meta.groups.map((x, k) => `@${k + 1}=${x.id}`).join(", ")}`);
      if (text.length > M.MAX_FOOTNOTE) throw new Error(`--footnote for ${id} is ${text.length} characters; the most is ${M.MAX_FOOTNOTE}.`);
      meta = M.updateGroup(meta, g.id, { footnote: text });
    }
    writeJson(file, M.MetaSchema.parse(meta));
    console.log(`${name}: ${meta.groups.filter((g) => g.footnote).length} of ${meta.groups.length} step(s) have a footnote`);
  },

  async "delete-slide"() {
    const [pdir, name] = options(args).pos;
    if (!pdir || !name) throw new Error("usage: delete-slide <presentation-dir> <name>");
    const P = await model("project");
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (!index.slides.includes(name)) throw new Error(`"${name}" is not in presentation.json.`);
    for (const ext of ["json", "svg", "mmd", "png"]) fs.rmSync(path.join(pdir, `${name}.${ext}`), { force: true });
    fs.rmSync(path.join(pdir, `${name}.assets`), { recursive: true, force: true });
    writeJson(indexFile, { ...index, slides: index.slides.filter((x) => x !== name) });
    console.log(`deleted slide ${name}`);
  },

  async "new-custom-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const spec = opt.spec?.[0], project = opt.project?.[0];
    if (!pdir || !name || !spec || !project) throw new Error("usage: new-custom-slide <presentation-dir> <name> --project <project> --spec <slide.json> [--width 1280] [--height 720] [--background #ffffff|$surface.bg] [--palette id]");
    const M = await model("presentation");
    const T = await model("template");
    const P = await model("project");
    const bad = M.validateName(name) ?? (name === P.RESERVED_SLIDE ? `"${name}" is reserved.` : null);
    if (bad) throw new Error(bad);
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (index.slides.some((s) => s.toLowerCase() === name.toLowerCase())) throw new Error(`A slide named "${name}" already exists here.`);
    const raw0 = JSON.parse(read(spec));
    const pick = await palettePick(project, opt, raw0);
    const raw = pick.PAL.resolveTokens(raw0, pick.palette);
    const tokens = JSON.stringify(raw) !== JSON.stringify(raw0) || /^\$/.test(opt.background?.[0] ?? "");
    const w = Number(opt.width?.[0] ?? 1280), h = Number(opt.height?.[0] ?? 720);
    const bg = opt.background?.[0] ? pick.PAL.resolveTokens(opt.background[0], pick.palette) : pick.explicit ? pick.palette.surface.bg : "#ffffff";
    const props = raw.props ?? [];
    const assets = new Map();
    for (const p of props) {
      if (p.kind !== "image") continue;
      const img = await takeImage(project, p.asset);
      let file = img.name, k = 1;
      while (assets.has(file) && !Buffer.from(assets.get(file)).equals(img.bytes)) file = img.name.replace(/(\.[^.]+)$/, `-${++k}$1`);
      assets.set(file, img.bytes);
      if (p.w === undefined && p.h === undefined) { p.w = Math.min(img.dims[0], 400); p.h = round2((p.w * img.dims[1]) / img.dims[0]); }
      else if (p.h === undefined) p.h = round2((p.w * img.dims[1]) / img.dims[0]);
      else if (p.w === undefined) p.w = round2((p.h * img.dims[0]) / img.dims[1]);
      p.asset = file;
    }
    const meta = M.MetaSchema.parse({ ...M.emptySvgMeta(), defaultRevealMode: "animated", ...raw, formatVersion: 1, diagramType: "svg", source: "svg", props, groups: raw.groups ?? [], references: raw.references ?? [], ...(pick.explicit || tokens ? { palette: pick.palette.id } : {}) });
    const svg = T.templateSvg({ canvas: { width: w, height: h, background: bg } });
    fs.writeFileSync(path.join(pdir, `${name}.svg`), svg);
    if (assets.size) {
      fs.mkdirSync(path.join(pdir, `${name}.assets`), { recursive: true });
      for (const [f, b] of assets) fs.writeFileSync(path.join(pdir, `${name}.assets`, f), b);
    }
    writeJson(path.join(pdir, `${name}.json`), meta);
    writeJson(indexFile, { ...index, slides: [...index.slides, name] });
    console.log(`created ${path.join(pdir, name)}.{svg,json}${assets.size ? ` and ${assets.size} image(s)` : ""}`);
    printSlide(meta);
  },

  async "palettes"() {
    const { pos, opt } = options(args);
    const project = pos[0];
    const PAL = await load("model/palette/index");
    const extra = project && exists(project) ? projectPalettes(project, PAL) : {};
    const all = { ...PAL.BUNDLED_PALETTES, ...extra };
    const yaml = project && exists(path.join(project, "project.yaml")) ? (await model("project")).parseProjectYaml(read(path.join(project, "project.yaml")), "").palette : undefined;
    console.log(`Palettes: ${Object.values(all).map((p) => `${p.id}${p.id === (yaml ?? PAL.DEFAULT_PALETTE) ? " (this project's default)" : ""}`).join(", ")}`);
    const show = opt.palette?.[0] ? [PAL.lookupPalette(opt.palette[0], extra)] : [PAL.lookupPalette(yaml ?? PAL.DEFAULT_PALETTE, extra)];
    for (const p of show) console.log(`\n${PAL.describePalette(p)}`);
    console.log("\nIn a spec write a token for a colour: $tone.indigo, $role.new, $text.ink, $surface.card, $line.flow. In a diagram spec give a node a role (\"role\": \"service\") or a tone.");
    console.log("Pick one for new slides with --palette <id> (or \"palette\" in the spec, or `palette:` in project.yaml). Add your own as <project>/palettes/<id>.palette.json.");
  },

  async "kit"() {
    const [project] = options(args).pos;
    if (!project) throw new Error("usage: kit <project>");
    const K = await load("model/kit/index");
    const { kit, icons } = K.loadKit(...Object.values(readKitFiles(project, K)), (await palettePick(project, {}, {})).palette);
    console.log(`Diagram kit (version ${kit.version}${exists(path.join(project, "diagram-kit")) ? ", with the project's own changes" : ", default"})`);
    const waiting = readSuggestions(project, K).filter((x) => x.status === "pending").length;
    if (waiting) console.log(`${waiting} suggestion(s) are waiting for a person to decide (dp suggestions ${project}).`);
    console.log("\nNode kinds:  card (icon badge, eyebrow, title, sub), hub (large centre node with chips and a serif title)");
    console.log(`Tones:       ${Object.entries(kit.tones).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    console.log(`Roles:       ${Object.entries(kit.roles).map(([k, v]) => `${k} (${v.tone}${v.accent ? ", accent" : ""})`).join(", ")}  (give a node "role" and the palette picks its colour; see: dp palettes ${project})`);
    console.log(`Icons:       ${Object.keys(icons).join(", ")}`);
    console.log(`Edge types:  ${Object.entries(kit.edges).map(([k, v]) => `${k} (${v.dash ? "dashed" : "solid"}, ${v.color})`).join(", ")}`);
    console.log("Sides:       an edge leaves a node's right (default) and enters its left; give exit/enter (left, right, top, bottom) for elbows; type feedback loops under the nodes");
    console.log(`\nTemplates:   ${[...new Set([...Object.keys(K.DEFAULT_DIAGRAM_TEMPLATES), ...templateFolders(project).filter((f) => /diagram/i.test(f))])].join(", ")}  (pass one as --template; the first, ${K.DEFAULT_DIAGRAM_TEMPLATE}, is the default: a title on top, the diagram below)`);
    console.log(`\nLayout: a grid. Each node has a column (0, 1, 2, ... left to right) and a row (0 is the main line, -1 above, 1 below). Steps reveal nodes; an edge appears with the later of its two nodes.`);
    console.log(`\nSpec (JSON): {\n  "title": "...", "eyebrow": {"number": "01", "text": "Data pipeline"}, "footer": "...",\n  "nodes": [{"id": "W", "title": "Wayfair WANDS", "eyebrow": "OPEN DATASET", "sub": "Public dataset", "icon": "globe", "tone": "indigo", "col": 0, "row": -1},\n            {"id": "S", "kind": "hub", "title": "The store", "eyebrow": "ONE PLACE", "icon": "database", "chips": ["customers", "products"], "col": 1}],\n  "edges": [{"from": "W", "to": "S"}, {"from": "S", "to": "W", "type": "feedback", "label": "raw records"}],\n  "steps": [{"name": "Sources", "notes": "narration", "nodes": ["W"]}, {"name": "The store", "notes": "...", "nodes": ["S"]}]\n}`);
  },

  async "kit-init"() {
    const [project] = options(args).pos;
    if (!project) throw new Error("usage: kit-init <project>");
    const K = await load("model/kit/index");
    const dir = path.join(project, "diagram-kit");
    if (exists(path.join(dir, "kit.json"))) throw new Error(`${dir}/kit.json already exists; edit it instead.`);
    fs.mkdirSync(path.join(dir, "icons"), { recursive: true });
    writeJson(path.join(dir, "kit.json"), K.DEFAULT_KIT);
    for (const [name, inner] of Object.entries(K.DEFAULT_ICONS)) fs.writeFileSync(path.join(dir, "icons", `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>\n`);
    console.log(`wrote ${dir}/kit.json and ${Object.keys(K.DEFAULT_ICONS).length} icons`);
    const T = await model("template");
    const S = await load("model/scene/index");
    for (const [folder, tpl] of Object.entries({ ...K.DEFAULT_DIAGRAM_TEMPLATES, ...S.DEFAULT_SCENE_TEMPLATES, ...K.DEFAULT_TITLE_TEMPLATES, ...K.DEFAULT_WALKTHROUGH_TEMPLATES })) {
      const tdir = path.join(project, "templates", folder);
      if (exists(path.join(tdir, "template.yaml"))) continue;
      fs.mkdirSync(tdir, { recursive: true });
      fs.writeFileSync(path.join(tdir, "template.yaml"), T.serializeTemplate(tpl));
      console.log(`wrote template ${folder} (the page a diagram slide sits in: edit it, or add your own and pass --template)`);
    }
  },

  async "title-init"() {
    const [project] = options(args).pos;
    if (!project) throw new Error("usage: title-init <project>");
    const K = await load("model/kit/index");
    const T = await model("template");
    for (const [folder, tpl] of Object.entries(K.DEFAULT_TITLE_TEMPLATES)) {
      const tdir = path.join(project, "templates", folder);
      if (exists(path.join(tdir, "template.yaml"))) { console.log(`template ${folder} already exists`); continue; }
      fs.mkdirSync(tdir, { recursive: true });
      fs.writeFileSync(path.join(tdir, "template.yaml"), T.serializeTemplate(tpl));
      console.log(`wrote template ${folder} (the first slide of every presentation: title, one line, what the learner will learn)`);
    }
  },

  async "suggest-walkthrough"() {
    const { pos, opt } = options(args);
    const [file] = pos;
    const scene = Number(opt.scene?.[0]), title = opt.title?.[0]?.trim(), description = opt.description?.[0]?.trim();
    if (!file || !Number.isInteger(scene) || !title || !description) throw new Error('usage: suggest-walkthrough <story-file> --scene <n> --title "..." --description "what it is for" [--objective "..."]... [--reference "..."]...');
    if (!file.endsWith(".story.md") || !exists(file)) throw new Error(`${file} is not a story file (<name>.story.md).`);
    const ST = await model("story");
    const story = ST.parseStory(read(file));
    const sc = story.scenes[scene - 1];
    if (!sc) throw new Error(`The story has ${story.scenes.length} scene(s); there is no scene ${scene}.`);
    if ((sc.walkthroughs ?? []).some((w) => w.title.toLowerCase() === title.toLowerCase())) throw new Error(`Scene ${scene} already has a walkthrough called "${title}".`);
    (sc.walkthroughs ??= []).push({ title, description, objectives: opt.objective ?? [], references: opt.reference ?? [], suggested: true });
    fs.writeFileSync(file, ST.serializeStory(story));
    console.log(`suggested walkthrough ${scene}.${sc.walkthroughs.length} "${title}" in ${file}. It waits for the instructor to accept it in the story screen; do not build a slide for it until then.`);
  },

  async "walkthrough-init"() {
    const [project] = options(args).pos;
    if (!project) throw new Error("usage: walkthrough-init <project>");
    const K = await load("model/kit/index");
    const T = await model("template");
    for (const [folder, tpl] of Object.entries(K.DEFAULT_WALKTHROUGH_TEMPLATES)) {
      const tdir = path.join(project, "templates", folder);
      if (exists(path.join(tdir, "template.yaml"))) { console.log(`template ${folder} already exists`); continue; }
      fs.mkdirSync(tdir, { recursive: true });
      fs.writeFileSync(path.join(tdir, "template.yaml"), T.serializeTemplate(tpl));
      console.log(`wrote template ${folder} (a walkthrough slide: where the instructor leaves the slides to show something live)`);
    }
  },

  async "suggest"() {
    const { pos, opt } = options(args);
    const [project] = pos;
    if (!project || !opt.type?.[0] || !opt.name?.[0] || !opt.reason?.[0]) throw new Error('usage: suggest <project> --type icon|tone|edge-type|feature --name <name> --reason "why it is needed" [--svg file.svg | --color #rrggbb [--width 3] [--dash 8,6] | --description "..."] [--slide name]');
    const K = await load("model/kit/index");
    const type = opt.type[0];
    const one = (k) => opt[k]?.[0];
    const raw = { type, name: one("name"), reason: one("reason"), ...(one("slide") ? { slide: one("slide") } : {}) };
    if (type === "icon") raw.svg = one("svg") ? read(one("svg")) : "";
    else if (type === "tone") raw.color = one("color");
    else if (type === "edge-type") Object.assign(raw, { color: one("color"), width: Number(one("width") ?? 2.5), ...(one("dash") ? { dash: one("dash").split(",").map(Number) } : {}) });
    else if (type === "feature") raw.description = one("description");
    else throw new Error("--type is icon, tone, edge-type or feature.");
    let input;
    try { input = K.NewSuggestionSchema.parse(raw); }
    catch (e) { throw new Error(e?.issues ? e.issues.map((i) => `${i.path.join(".") || "(suggestion)"}: ${i.message}`).join("\n") : e.message); }
    const { kit, icons } = K.loadKit(...Object.values(readKitFiles(project, K)));
    const problem = K.checkNew(input, kit, icons, readSuggestions(project, K));
    if (problem) throw new Error(problem);
    const made = K.makeSuggestion(input, new Date());
    writeSuggestion(project, made);
    console.log(`filed ${made.id}: waiting for a person to accept or decline it. Until then, build the slide with what the kit has.`);
  },

  async "suggestions"() {
    const { pos, opt } = options(args);
    const [project] = pos;
    if (!project) throw new Error("usage: suggestions <project> [--status pending|accepted|declined]");
    const K = await load("model/kit/index");
    const list = readSuggestions(project, K).filter((s) => !opt.status?.[0] || s.status === opt.status[0]);
    if (!list.length) return console.log("no suggestions");
    for (const s of list) console.log(K.describeSuggestion(s) + (s.note ? `  [${s.note}]` : ""));
  },

  async "accept"() { await decide("accepted"); },
  async "decline"() { await decide("declined"); },

  async "new-diagram-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const spec = opt.spec?.[0], project = opt.project?.[0];
    if (!pdir || !name || !spec || !project) throw new Error("usage: new-diagram-slide <presentation-dir> <name> --project <project> --spec <diagram.json> [--template <folder>] [--title t] [--palette id] [--dry-run]");
    const M = await model("presentation");
    const P = await model("project");
    const K = await load("model/kit/index");
    const bad = M.validateName(name) ?? (name === P.RESERVED_SLIDE ? `"${name}" is reserved.` : null);
    if (bad) throw new Error(bad);
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (index.slides.some((s) => s.toLowerCase() === name.toLowerCase())) throw new Error(`A slide named "${name}" already exists here.`);
    const rawSpec = JSON.parse(read(spec));
    const pick = await palettePick(project, opt, rawSpec);
    const kitFiles = readKitFiles(project, K);
    const { kit, icons } = K.loadKit(kitFiles.kit, kitFiles.icons, pick.palette);
    let built;
    try { built = K.buildDiagram(rawSpec, kit, icons); }
    catch (e) { throw new Error(e?.issues ? e.issues.map((i) => `${i.path.join(".") || "(spec)"}: ${i.message}`).join("\n") : e.message); }
    // The slide is made from a template: the project's own (templates/<folder>, which a person can edit) or, when it has none of that name, the kit's default.
    const folder = opt.template?.[0] ?? K.DEFAULT_DIAGRAM_TEMPLATE;
    const t = exists(path.join(project, "templates", folder, "template.yaml")) ? await loadTemplate(project, folder) : K.DEFAULT_DIAGRAM_TEMPLATES[folder];
    if (!t) throw new Error(`No template "${folder}" in ${project}/templates, and the kit has no default of that name (${Object.keys(K.DEFAULT_DIAGRAM_TEMPLATES).join(", ")}). Run: dp templates ${project}`);
    const title = opt.title?.[0] ?? built.title;
    if (!title) throw new Error("The slide needs a title: put \"title\" in the spec or pass --title.");
    const slide = K.buildKitSlide(built, t, title);
    const meta = M.MetaSchema.parse({ ...M.emptySvgMeta(), defaultRevealMode: "animated", formatVersion: 1, base: [], groups: slide.groups, props: slide.props, references: [], template: { name: folder }, ...(pick.explicit ? { palette: pick.palette.id } : {}) });
    for (const w of [...built.warnings, ...slide.warnings]) console.log(`warning: ${w}`);
    if (opt["dry-run"]) { console.log(`dry run: ${t.canvas.width}x${t.canvas.height} on template ${folder}, ${slide.groups.length} step(s), nothing written`); return; }
    fs.writeFileSync(path.join(pdir, `${name}.svg`), slide.svg);
    writeJson(path.join(pdir, `${name}.json`), meta);
    writeJson(indexFile, { ...index, slides: [...index.slides, name] });
    console.log(`created ${path.join(pdir, name)}.{svg,json} from template ${folder}: ${slide.groups.length} step(s)`);
    for (const g of slide.groups) console.log(`  step ${g.id} "${g.name}": ${g.elements.length} element(s)`);
  },

  async "new-pattern-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const spec = opt.spec?.[0], project = opt.project?.[0];
    if (!pdir || !name || !spec || !project) throw new Error("usage: new-pattern-slide <presentation-dir> <name> --project <project> --spec <pattern.json> [--template <folder>] [--palette id] [--dry-run]");
    const S = await load("model/scene/index");
    const raw = JSON.parse(read(spec));
    const r = S.tryBuildPattern(raw);
    if (r.error) throw new Error(r.error);
    const pick = await palettePick(project, opt, raw);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dp-pattern-"));
    const sceneSpec = JSON.stringify(r.scene);
    let out = sceneSpec;
    for (const ic of r.icons) {
      const color = pick.PAL.resolveTokens({ c: `$tone.${ic.tone}` }, pick.palette).c;
      const file = path.join(tmp, `${ic.icon}-${ic.tone}.svg`);
      fs.writeFileSync(file, S.iconSvg(ic.icon, color));
      out = out.split(`@icon:${ic.icon}:${ic.tone}`).join(file);
    }
    const sceneFile = path.join(tmp, "scene.json");
    fs.writeFileSync(sceneFile, out);
    const rest = [];
    for (const k of ["template", "palette", "dry-run"]) if (opt[k]) rest.push(`--${k}`, ...(k === "dry-run" ? [] : [opt[k][0]]));
    args.splice(0, args.length, pdir, name, "--project", project, "--spec", sceneFile, ...rest);
    await commands["new-scene-slide"]();
  },

  async "new-scene-slide"() {
    const { pos, opt } = options(args);
    const [pdir, name] = pos;
    const spec = opt.spec?.[0], project = opt.project?.[0];
    if (!pdir || !name || !spec || !project) throw new Error("usage: new-scene-slide <presentation-dir> <name> --project <project> --spec <scene.json> [--template <folder>] [--title t] [--palette id] [--dry-run]");
    const M = await model("presentation");
    const P = await model("project");
    const S = await load("model/scene/index");
    const bad = M.validateName(name) ?? (name === P.RESERVED_SLIDE ? `"${name}" is reserved.` : null);
    if (bad) throw new Error(bad);
    const indexFile = path.join(pdir, "presentation.json");
    const index = P.PresentationIndexSchema.parse(JSON.parse(read(indexFile)));
    if (index.slides.some((s) => s.toLowerCase() === name.toLowerCase())) throw new Error(`A slide named "${name}" already exists here.`);
    const raw0 = JSON.parse(read(spec));
    const pick = await palettePick(project, opt, raw0);
    const raw = pick.PAL.resolveTokens(raw0, pick.palette);
    // images come from the project's library (or a path); an svg becomes a png, so the layer's file name can change
    const assets = new Map();
    for (const l of raw.layers ?? []) {
      if (l?.kind !== "image" || typeof l.asset !== "string") continue;
      const img = await takeImage(project, l.asset);
      l.asset = img.name;
      assets.set(img.name, img.bytes);
    }
    // The slide sits in a template: the project's own (templates/<folder>) or the default of that name. Its title is pinned (Group 0) and the layers go in its content area.
    const folder = opt.template?.[0] ?? S.DEFAULT_SCENE_TEMPLATE;
    const t = exists(path.join(project, "templates", folder, "template.yaml")) ? await loadTemplate(project, folder) : S.DEFAULT_SCENE_TEMPLATES[folder];
    if (!t) throw new Error(`No template "${folder}" in ${project}/templates, and there is no default of that name (${Object.keys(S.DEFAULT_SCENE_TEMPLATES).join(", ")}). Run: dp templates ${project}`);
    if (opt.title?.[0]) raw.title = opt.title[0];
    const r = S.compileScene(raw, t);
    if (r.errors) throw new Error(r.errors.join("\n"));
    const { scene } = r;
    const meta = M.MetaSchema.parse({ ...M.emptySvgMeta(), defaultRevealMode: "animated", formatVersion: 1, base: [], groups: scene.groups, props: scene.props, references: [], template: { name: folder }, ...(pick.explicit || JSON.stringify(raw) !== JSON.stringify(raw0) ? { palette: pick.palette.id } : {}) });
    for (const w of scene.warnings) console.log(`warning: ${w}`);
    if (opt["dry-run"]) { console.log(`dry run: ${scene.groups.length} beat(s), ${scene.props.length} layer(s), ${assets.size} image(s), nothing written`); return; }
    fs.writeFileSync(path.join(pdir, `${name}.svg`), scene.svg);
    writeJson(path.join(pdir, `${name}.json`), meta);
    if (assets.size) {
      fs.mkdirSync(path.join(pdir, `${name}.assets`), { recursive: true });
      for (const [f, b] of assets) fs.writeFileSync(path.join(pdir, `${name}.assets`, f), b);
    }
    writeJson(indexFile, { ...index, slides: [...index.slides, name] });
    console.log(`created ${path.join(pdir, name)}.{svg,json}: ${scene.groups.length} beat(s)`);
    for (const g of scene.groups) console.log(`  step ${g.id} "${g.name}": ${g.props?.length ?? 0} layer(s) enter, ${g.effects?.length ?? 0} effect(s)`);
  },

  async "diagram-svg"() {
    const { opt } = options(args);
    const spec = opt.spec?.[0], project = opt.project?.[0], out = opt.out?.[0];
    if (!spec || !project || !out) throw new Error("usage: diagram-svg --project <project> --spec <diagram.json> --out <file.svg> [--palette id]");
    const K = await load("model/kit/index");
    const rawSpec = JSON.parse(read(spec));
    const pick = await palettePick(project, opt, rawSpec);
    const kitFiles = readKitFiles(project, K);
    const { kit, icons } = K.loadKit(kitFiles.kit, kitFiles.icons, pick.palette);
    let built;
    try { built = K.buildDiagram(rawSpec, kit, icons); }
    catch (e) { throw new Error(e?.issues ? e.issues.map((i) => `${i.path.join(".") || "(spec)"}: ${i.message}`).join("\n") : e.message); }
    for (const w of built.warnings) console.log(`warning: ${w}`);
    fs.writeFileSync(out, built.svg);
    console.log(`wrote ${out}: just the flow, ${built.width}x${built.height}, no title or background`);
  },

  async "check-templates"() {
    const [project] = options(args).pos;
    if (!project) throw new Error("usage: check-templates <project>");
    const T = await model("template");
    let bad = 0;
    for (const folder of templateFolders(project)) {
      try {
        const t = await loadTemplate(project, folder);
        const dir = path.join(project, "templates", folder);
        const problems = [], warns = [];
        for (const a of T.templateAssets(t)) if (!exists(path.join(dir, a))) problems.push(`image ${a} is missing`);
        for (const [gid, g] of Object.entries(t.groups)) {
          for (const e of g.elements) if (!(e in t.elements)) problems.push(`step ${gid} lists unknown element ${e}`);
          for (const [mid, m] of Object.entries(g.motion ?? {})) if (!m.target.startsWith("@") && !(m.target in t.elements)) problems.push(`step ${gid} motion ${mid} targets unknown ${m.target}`);
        }
        for (const [id, x] of Object.entries(t.extend ?? {})) for (const u of x.unit) if (!(u in t.elements)) problems.push(`extension ${id} copies unknown element ${u}`);
        for (const [id, e] of Object.entries(t.elements)) {
          if (e.kind !== "line" && (e.x < 0 || e.y < 0 || e.x + (e.w ?? 0) > t.canvas.width || e.y + (e.h ?? 0) > t.canvas.height)) warns.push(`element ${id} reaches past the ${t.canvas.width}x${t.canvas.height} canvas (fine for a deliberate bleed)`);
        }
        if (!t.description) problems.push("no description");
        if (!t.whenToUse.length) problems.push("no when_to_use lines");
        if (!t.tags.length) problems.push("no tags");
        console.log(`${problems.length ? "PROBLEM" : "ok     "} ${folder}${problems.length ? `: ${problems.join("; ")}` : ""}${warns.length ? `  (note: ${warns.join("; ")})` : ""}`);
        bad += problems.length ? 1 : 0;
      } catch (e) { console.log(`PROBLEM ${folder}: ${e.message}`); bad++; }
    }
    return done(bad ? 1 : 0);
  },

  async "mermaid-elements"() {
    const [file] = options(args).pos;
    if (!file) throw new Error("usage: mermaid-elements <file.mmd>");
    await model("presentation"); // starts the module loader
    const r = await mermaidElements(read(file));
    if (r.error) throw new Error(`The diagram does not render: ${r.error}`);
    console.log("NODES");
    r.nodes.forEach((n) => console.log(`  ${n.key}  "${shorten(n.text, 60)}"`));
    console.log("ARROWS (use these exact keys; the numbers are Mermaid's)");
    r.edges.forEach((e) => console.log(`  ${e.key}  ${e.from} -> ${e.to}${e.text ? `  "${e.text}"` : ""}`));
    if (r.subgraphs.length) { console.log("SUBGRAPHS (a box around nodes; its own key, separate from the nodes inside)"); r.subgraphs.forEach((s) => console.log(`  ${s.key}  "${s.title}"  holds ${s.nodes.join(", ")}`)); }
    console.log(`\n${r.nodes.length} nodes, ${r.edges.length} arrows, ${r.subgraphs.length} subgraphs. Every one of these must be in exactly one step.`);
  },

  async validate() {
    const [target] = options(args).pos;
    if (!target) throw new Error("usage: validate <project|section|presentation|slide-json>");
    const M = await model("presentation");
    const P = await model("project");
    const F = await model("effects");
    const PALV = await load("model/palette/index");
    const NARR = await load("model/narration");
    const ST = await model("story");
    const problems = [], notes = [], mermaidChecks = [];
    const slideJson = (file) => {
      const base = file.replace(/\.json$/, "");
      const where = path.basename(base);
      let meta;
      try { meta = M.parseMeta(read(file)); } catch (e) { problems.push(`${where}: ${e.issues ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : e.message}`); return; }
      const svg = exists(`${base}.svg`), mmd = exists(`${base}.mmd`);
      if (svg === mmd) problems.push(`${where}: needs exactly one of ${where}.svg or ${where}.mmd.`);
      if (M.sourceKind(meta) === "svg" && !svg) problems.push(`${where}: source is svg but ${where}.svg is missing.`);
      if (M.sourceKind(meta) === "mermaid" && mmd) mermaidChecks.push(checkMermaid(read(`${base}.mmd`), meta, where, (m) => problems.push(m)).catch((e) => notes.push(`${where}: the flowchart was not checked (${String(e.message).split(".")[0]}).`)));
      const props = meta.props ?? [];
      const ids = new Set(props.map((p) => p.id));
      const owned = new Set();
      const walk = (g) => { (g.props ?? []).forEach((id) => { if (!ids.has(id)) problems.push(`${where}: step "${g.name}" lists unknown prop "${id}".`); if (owned.has(id)) problems.push(`${where}: prop "${id}" is in two steps.`); owned.add(id); }); (g.effects ?? []).forEach((e) => { if (!e.target.includes(":") && !ids.has(e.target)) problems.push(`${where}: effect ${e.id} targets unknown prop "${e.target}".`); }); (g.children ?? []).forEach(walk); };
      meta.groups.forEach(walk);
      const fromStart = [];
      for (const p of props) {
        if (p.kind === "image" && !exists(path.join(`${base}.assets`, p.asset))) problems.push(`${where}: image prop "${p.id}" needs ${where}.assets/${p.asset}, which is missing.`);
        if (!owned.has(p.id) && !p.pin) fromStart.push(p.id);
      }
      if (fromStart.length) notes.push(`${where}: ${fromStart.length} element(s) are in no step, so they are visible from the start (right for a title or backdrop, wrong for content): ${fromStart.slice(0, 6).join(", ")}${fromStart.length > 6 ? ", ..." : ""}`);
      const canvas = svg ? /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(read(`${base}.svg`)) : null;
      if (canvas) {
        const [cw, ch] = [Number(canvas[1]), Number(canvas[2])];
        for (const p of props) {
          if (p.pin) continue;
          const w = p.kind === "text" ? p.w ?? 0 : p.w, h = p.kind === "text" ? 0 : p.h;
          const over = Math.max(-p.x, -p.y, w ? p.x + w - cw : 0, h ? p.y + h - ch : 0);
          if (over > 0.1 * Math.min(cw, ch)) problems.push(`${where}: "${p.id}" sticks out of the ${cw}x${ch} canvas by ${Math.round(over)}.`);
          else if (over > 1) notes.push(`${where}: "${p.id}" reaches ${Math.round(over)} past the canvas edge.`);
          if (p.kind === "text") {
            const lines = p.text.split("\n").reduce((n, line) => n + (p.w ? Math.max(1, Math.ceil((line.length * p.fontSize * 0.55) / p.w)) : 1), 0);
            if (p.y + lines * p.fontSize * 1.25 > ch + 1) problems.push(`${where}: text "${p.id}" probably runs past the bottom (about ${lines} lines at ${p.fontSize}px).`);
            if (!p.w && p.x + p.text.length * p.fontSize * 0.55 > cw) notes.push(`${where}: text "${p.id}" has no wrap width and may run off the right edge.`);
          }
        }
      }
      if (meta.palette) {
        try {
          const root = findProjectRoot(path.dirname(file));
          const pal = PALV.lookupPalette(meta.palette, projectPalettes(root, PALV));
          const ok = PALV.paletteHexes(pal);
          const off = PALV.colorsUsed(meta).filter((c) => !ok.has(c.hex));
          if (off.length) notes.push(`${where}: ${off.length} colour(s) are outside the "${pal.id}" palette: ${[...new Set(off.map((c) => `${c.hex} (${c.where})`))].slice(0, 5).join(", ")}. Use a token such as $tone.indigo or $text.ink.`);
        } catch (e) { notes.push(`${where}: palette "${meta.palette}" was not checked: ${e.message.split(".")[0]}.`); }
      }
      if (meta.groups.length === 0) notes.push(`${where}: has no steps, so it cannot be played step by step.`);
      meta.groups.forEach((g) => {
        if (!g.notes.trim() && !g.page) notes.push(`${where}: step "${g.name}" has no narration.`);
        const dir = NARR.directionsIn(g.notes);
        if (dir.length) notes.push(`${where}: step "${g.name}" narration has instructions to the instructor, not words to speak: "${dir[0]}"${dir.length > 1 ? ` (+${dir.length - 1} more)` : ""}. Rewrite it as what the instructor says.`);
      });
      void F;
    };
    const presentation = (dir) => {
      let idx;
      try { idx = P.PresentationIndexSchema.parse(JSON.parse(read(path.join(dir, "presentation.json")))); } catch (e) { problems.push(`${dir}: presentation.json: ${e.message}`); return; }
      const on = new Set(idx.slides);
      if (idx.slides.length) {
        // every presentation starts with a title slide that says what the learner will learn (Phase 73)
        const first = idx.slides[0];
        let tpl = "";
        try { tpl = M.parseMeta(read(path.join(dir, `${first}.json`))).template?.name ?? ""; } catch { /* reported below */ }
        if (!/title/i.test(first) && !/title/i.test(tpl)) notes.push(`${path.basename(dir)}: the first slide "${first}" is not a title slide. Every presentation starts with one that says what the learner will learn: build it from a title template (dp title-init <project>, then dp new-slide ... --template title-slide-dark) and name it NN-title.`);
      }
      idx.slides.forEach((s) => (exists(path.join(dir, `${s}.json`)) ? slideJson(path.join(dir, `${s}.json`)) : problems.push(`${path.basename(dir)}: slide "${s}" is in presentation.json but ${s}.json is missing.`)));
      fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "presentation.json" && !on.has(f.replace(/\.json$/, ""))).forEach((f) => notes.push(`${path.basename(dir)}: ${f} is not listed in presentation.json, so it is not shown.`));
      // a slide that morphs in from the one before it should share something with it (a prop id, or a diagram element)
      let before = null;
      for (const s of idx.slides) {
        const f = path.join(dir, `${s}.json`);
        let meta = null;
        try { meta = exists(f) ? M.parseMeta(read(f)) : null; } catch { meta = null; }
        if (!meta) { before = null; continue; }
        const ids = new Set([...(meta.props ?? []).map((p) => `p:${p.id}`), ...(meta.base ?? []), ...meta.groups.flatMap((g) => g.elements ?? [])]);
        if (meta.transition?.effect === "morph") {
          if (!before) notes.push(`${s}: asks for a morph but has no slide before it.`);
          else if (![...ids].some((k) => before.has(k))) notes.push(`${s}: asks for a morph, but shares no prop id or diagram element with the slide before it, so the morph is only a fade. Give the things that carry over the same ids.`);
        }
        before = ids;
      }
      console.log(`${path.basename(dir)}: ${idx.slides.length} slide(s)`);
    };
    const section = (dir) => {
      subdirs(dir).filter((d) => P.parseFolder(d)).forEach((d) => presentation(path.join(dir, d)));
      // a story file (<name>.story.md) and its presentation folder share one name
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".story.md"))) {
        const base = f.slice(0, -".story.md".length);
        if (!exists(path.join(dir, base, "presentation.json"))) notes.push(`${path.basename(dir)}: story ${f} has no presentation folder ${base}/ yet. Build it (story-to-slides); dp new-presentation ${dir} --story ${path.join(dir, f)} makes the folder.`);
        const walks = ST.parseStory(read(path.join(dir, f))).scenes.flatMap((s) => s.walkthroughs ?? []);
        const waiting = walks.filter((w) => w.suggested).length;
        if (waiting) notes.push(`${path.basename(dir)}: story ${f} has ${waiting} walkthrough(s) suggested by the AI that the instructor has not accepted yet. They become slides only when accepted (in the story screen).`);
        const m = /^# Name\s*\n([^\n]*)/m.exec(read(path.join(dir, f)));
        if (m && m[1].trim() && m[1].trim() !== base && !m[1].includes("<")) notes.push(`${path.basename(dir)}: ${f} says "# Name ${m[1].trim()}" but its file name is ${base}. They must match.`);
      }
    };
    if (target.endsWith(".json")) slideJson(target);
    else if (exists(path.join(target, "presentation.json"))) presentation(target);
    else if (exists(path.join(target, "section.md"))) section(target);
    else subdirs(target).filter((d) => P.parseFolder(d)).forEach((d) => section(path.join(target, d)));
    await Promise.all(mermaidChecks);
    notes.forEach((n) => console.log(`note: ${n}`));
    problems.forEach((p) => console.log(`PROBLEM: ${p}`));
    console.log(problems.length ? `\n${problems.length} problem(s).` : "\nOK: no problems.");
    return done(problems.length ? 1 : 0);
  },

  async preview() {
    const { pos, opt } = options(args);
    const [pdir, slide] = pos;
    if (!pdir) throw new Error("usage: preview <presentation-dir> [slide] [--step n|all] [--out dir]");
    const step = opt.step?.[0];
    const out = opt.out?.[0] ?? path.join(os.tmpdir(), "dp-preview", path.basename(path.resolve(pdir)));
    const measured = await measureSlides(pdir, slide, { steps: step === undefined ? undefined : step, shots: out });
    const n = await reportLint(measured);
    return done(n ? 1 : 0);
  },

  async lint() {
    const [pdir, slide] = options(args).pos;
    if (!pdir) throw new Error("usage: lint <presentation-dir> [slide]");
    const n = await reportLint(await measureSlides(pdir, slide, {}));
    return done(n ? 1 : 0);
  },

  async outline() {
    const [pdir] = options(args).pos;
    const M = await model("presentation");
    const P = await model("project");
    const idx = P.PresentationIndexSchema.parse(JSON.parse(read(path.join(pdir, "presentation.json"))));
    idx.slides.forEach((s, i) => {
      console.log(`\n${i + 1}. ${s}`);
      printSlide(M.parseMeta(read(path.join(pdir, `${s}.json`))));
    });
  },
};

/** The folder with `project.yaml`, at or above `from`; null when there is none. */
function findProjectRoot(from) {
  let d = path.resolve(from);
  for (;;) {
    if (exists(path.join(d, "project.yaml"))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** The project's own palettes (`palettes/*.palette.json`), by id. A shipped id cannot be reused. */
function projectPalettes(project, PAL) {
  const out = {};
  const dir = project && path.join(project, "palettes");
  if (!dir || !exists(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".palette.json")).sort()) {
    const p = PAL.parsePalette(JSON.parse(read(path.join(dir, f))), `palettes/${f}`);
    if (PAL.BUNDLED_PALETTES[p.id]) throw new Error(`palettes/${f}: "${p.id}" is a palette that ships with the app; give yours another id.`);
    if (p.id !== f.replace(/\.palette\.json$/, "")) throw new Error(`palettes/${f}: the id "${p.id}" must match the file name.`);
    out[p.id] = p;
  }
  return out;
}

/**
 * The palette for a new slide: --palette, else the spec's own "palette", else the project's (`palette:` in project.yaml), else the default.
 * `explicit` is true when someone named one, so the slide records it and `validate` checks its colours.
 */
async function palettePick(project, opt, raw) {
  const PAL = await load("model/palette/index");
  const P = await model("project");
  const extra = projectPalettes(project, PAL);
  const yaml = exists(path.join(project, "project.yaml")) ? P.parseProjectYaml(read(path.join(project, "project.yaml")), "").palette : undefined;
  const id = opt?.palette?.[0] ?? raw?.palette ?? yaml;
  return { palette: PAL.lookupPalette(id ?? PAL.DEFAULT_PALETTE, extra), explicit: !!id, PAL, extra };
}

/** The project's own kit changes (`diagram-kit/kit.json`) and icons (`diagram-kit/icons/*.svg`), if it has any. Returns [kit, icons] for `loadKit`. */
function readKitFiles(project, K) {
  const dir = path.join(project, "diagram-kit");
  const out = { kit: undefined, icons: {} };
  if (exists(path.join(dir, "kit.json"))) out.kit = JSON.parse(read(path.join(dir, "kit.json")));
  const idir = path.join(dir, "icons");
  if (exists(idir)) for (const f of fs.readdirSync(idir).filter((x) => x.endsWith(".svg"))) {
    const inner = K.parseIconSvg(read(path.join(idir, f)));
    if (inner) out.icons[f.replace(/\.svg$/, "")] = inner;
    else console.log(`warning: icons/${f} is not plain shapes, so it was ignored`);
  }
  return out;
}

/** The suggestions filed for a project's kit (`diagram-kit/suggestions/*.json`), oldest first. */
function readSuggestions(project, K) {
  const dir = path.join(project, "diagram-kit", "suggestions");
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => K.SuggestionSchema.parse(JSON.parse(read(path.join(dir, f))))).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
function writeSuggestion(project, s) {
  const dir = path.join(project, "diagram-kit", "suggestions");
  fs.mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, `${s.id}.json`), s);
}
/** accept or decline one suggestion; accepting writes the files it stands for. */
async function decide(status) {
  const { pos, opt } = options(args);
  const [project, id] = pos;
  if (!project || !id) throw new Error(`usage: ${status === "accepted" ? "accept" : "decline"} <project> <id> [--note "..."]`);
  const K = await load("model/kit/index");
  const s = readSuggestions(project, K).find((x) => x.id === id);
  if (!s) throw new Error(`No suggestion "${id}". List them with: suggestions <project>`);
  const done = K.decide(s, status, new Date(), opt.note?.[0]);
  const writes = status === "accepted" ? K.planAccept(s, exists(path.join(project, "diagram-kit", "kit.json")) ? JSON.parse(read(path.join(project, "diagram-kit", "kit.json"))) : undefined) : [];
  for (const w of writes) {
    const file = path.join(project, "diagram-kit", w.path);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, w.content);
  }
  writeSuggestion(project, done);
  console.log(`${status} ${id}${writes.length ? `: wrote ${writes.map((w) => `diagram-kit/${w.path}`).join(", ")}` : s.type === "feature" ? ": recorded; it needs a developer to build it" : ""}`);
}

function printSlide(meta) {
  const props = new Map((meta.props ?? []).map((p) => [p.id, p]));
  console.log(`  ${meta.groups.length} step(s), ${props.size} element(s)`);
  for (const g of meta.groups) {
    console.log(`  step @${meta.groups.indexOf(g) + 1} ${g.id}: "${g.name}"${g.page ? ` -> page ${g.page.name}` : ""}`);
    for (const id of g.props ?? []) {
      const p = props.get(id);
      console.log(`      ${id} ${p?.kind ?? "?"}${p?.kind === "text" ? `: ${shorten(p.text, 70)}` : p?.kind === "image" ? `: ${p.asset}` : ""}`);
    }
    if (g.notes) console.log(`      narration: ${shorten(g.notes, 110)}`);
  }
}

if (!cmd || !commands[cmd]) {
  console.log(read(fileURLToPath(import.meta.url)).split("\n").slice(2, 48).join("\n").replace(/^ \* ?/gm, ""));
  await done(cmd ? 1 : 0);
}
try {
  await commands[cmd]();
  await done(0);
} catch (e) {
  await die(e?.issues ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : e?.message ?? String(e));
}
