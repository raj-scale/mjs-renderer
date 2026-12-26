import { it } from "vitest";
import fs from "node:fs";
import { MetaSchema } from "../src/model/presentation";
import { parseTemplate, templateAssets, templateSvg, templateToMeta } from "../src/model/template";
it.skipIf(!process.env.TPL)("gen", () => {
  const [tpl, dest, slide, tags] = [process.env.TPL!, process.env.DEST!, process.env.SLIDE!, (process.env.TAGS ?? "").split(",").filter(Boolean)];
  const tdir = fs.existsSync(`samples/project/templates/EDv1/${tpl}`) ? `samples/project/templates/EDv1/${tpl}` : `samples/project/templates/${tpl}`;
  const base = `${dest}/${slide}`;
  const t = parseTemplate(fs.readFileSync(`${tdir}/template.yaml`, "utf8"));
  const meta = MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], tags: [...tags, "template"], ...templateToMeta(t) });
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(base + ".json", JSON.stringify(meta, null, 2) + "\n");
  fs.writeFileSync(base + ".svg", templateSvg(t));
  fs.rmSync(base + ".png", { force: true });
  fs.rmSync(base + ".assets", { recursive: true, force: true });
  const used = new Set((meta.props ?? []).flatMap((p: any) => (p.kind === "image" ? [p.asset] : [])));
  const assets = templateAssets(t).filter((a) => used.has(a));
  if (assets.length) { fs.mkdirSync(base + ".assets", { recursive: true }); for (const a of assets) fs.copyFileSync(`${tdir}/${a}`, `${base}.assets/${a}`); }
});
