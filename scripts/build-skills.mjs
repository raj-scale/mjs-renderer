// Builds public/ai-skills/: what the app's "AI skills" page installs into a project folder.
//   manifest.json                    version, the files (path, sha256, size) and the AGENTS.md block
//   .claude/skills/<name>/SKILL.md   the skills, with the tool's path rewritten for an installed project
//   .claude/tools/dp.mjs             the command line, bundled with the model code and zod (needs only Node)
//   .claude/tools/vendor/mermaid.min.js   the Mermaid build the tool renders flowcharts with
import { build } from "vite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = process.cwd();
const out = path.join(root, "public", "ai-skills");
const tmp = path.join(root, "node_modules", ".cache", "dp-bundle");
const SKILLS = path.join(root, "skills");

// 1. the tool, bundled
fs.rmSync(tmp, { recursive: true, force: true });
await build({
  root,
  configFile: false,
  logLevel: "warn",
  ssr: { noExternal: true },
  build: { ssr: path.join(SKILLS, "tools", "bundle-entry.ts"), outDir: tmp, emptyOutDir: true, target: "node20", minify: false, rollupOptions: { output: { format: "es", entryFileNames: "dp.mjs", inlineDynamicImports: true } } },
});
const bundle = fs.readFileSync(path.join(tmp, "dp.mjs"), "utf8");

// 2. the skills, rewritten for a project that holds them in .claude/
const TOOL_REPO = "node skills/tools/dp.mjs";
const TOOL_PROJECT = "node .claude/tools/dp.mjs";
/** [text in the repository's skill, text in an installed one]. A miss fails the build, so the two cannot drift apart unnoticed. */
const REWRITES = {
  "build-presentation": [
    ["Run from the repository root (the folder with `package.json`). `dp` below means `node skills/tools/dp.mjs`.", "Run from the project folder (the one that holds `.claude`), so `$PROJECT` is `.`. `dp` below means `node .claude/tools/dp.mjs`. It needs Node 20 or later; Mermaid flowcharts and SVG icons also need Playwright (`npm i -D playwright && npx playwright install chromium`, once)."],
    ["If you can run the app (`npm run dev`) and a browser, look at least at the first slide of each template you used.", "If you can open the app in a browser, look at least at the first slide of each template you used."],
  ],
  "fill-templates": [["(`node skills/tools/dp.mjs`, run from the repository root)", "(`node .claude/tools/dp.mjs`, run from the project folder)"]],
  "author-templates": [["(`npm run dev`, then Templates in the app)", "(open the Templates screen in the app)"]],
};
const files = [];
const put = (rel, content) => {
  const target = path.join(out, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  const bytes = Buffer.from(content);
  files.push({ path: rel.split(path.sep).join("/"), sha256: crypto.createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
};

fs.rmSync(out, { recursive: true, force: true });
const names = fs.readdirSync(SKILLS, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(SKILLS, e.name, "SKILL.md"))).map((e) => e.name).sort();
for (const name of names) {
  let text = fs.readFileSync(path.join(SKILLS, name, "SKILL.md"), "utf8");
  for (const [from, to] of REWRITES[name] ?? []) {
    if (!text.includes(from)) throw new Error(`build-skills: skills/${name}/SKILL.md no longer contains the text to rewrite: ${from.slice(0, 70)}...`);
    text = text.replace(from, to);
  }
  text = text.split(TOOL_REPO).join(TOOL_PROJECT);
  if (/npm run dev|skills\/tools|repository root/.test(text)) throw new Error(`build-skills: skills/${name}/SKILL.md still has a repository-only instruction after rewriting.`);
  put(`.claude/skills/${name}/SKILL.md`, text);
  for (const extra of fs.readdirSync(path.join(SKILLS, name)).filter((f) => /^story-template.*\.md$/.test(f))) put(`.claude/skills/${name}/${extra}`, fs.readFileSync(path.join(SKILLS, name, extra)));
}
put(".claude/tools/dp.mjs", bundle);
put(".claude/tools/vendor/mermaid.min.js", fs.readFileSync(path.join(root, "node_modules", "mermaid", "dist", "mermaid.min.js")));

// 3. the manifest
const version = crypto.createHash("sha256").update(files.map((f) => `${f.path}:${f.sha256}`).join("\n")).digest("hex").slice(0, 12);
const list = names.map((n) => `- \`${n}\`: .claude/skills/${n}/SKILL.md`).join("\n");
const agents = `Diagram Player presentations in this folder are built with the skills in \`.claude/skills/\`. Start with \`.claude/skills/build-presentation/SKILL.md\`, then read the skill for each kind of slide you use:\n${list}\n\nThe command line the skills use is \`node .claude/tools/dp.mjs\`. Do not write slide files by hand.`;
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ version, skills: names, files, agents }, null, 2) + "\n");
console.log(`ai-skills ${version}: ${names.length} skills, ${files.length} files (${Math.round(bundle.length / 1024)} kB tool)`);
fs.rmSync(tmp, { recursive: true, force: true });
