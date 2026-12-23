import fs from "node:fs";
import { describe, expect, test } from "vitest";
import { MetaSchema } from "../src/model/presentation";
import { parseTemplate, templateAssets, templateToMeta } from "../src/model/template";

// The EDv2 templates follow the EDD v6 style spec (midnight navy, amber, mint, serif headline, icon badges).
const DIR = "samples/project/templates/EDv2";
describe("EDv2 templates (style v6)", () => {
  const names = fs.readdirSync(DIR);
  test("there is one for each EDv1 template, and a section divider", () => {
    expect(names.length).toBe(fs.readdirSync("samples/project/templates/EDv1").length + 1);
    expect(names).toContain("ED2-section-divider");
  });
  for (const n of names) {
    const text = fs.readFileSync(`${DIR}/${n}/template.yaml`, "utf8");
    test(`${n} parses, makes a valid slide, has all its images and leaves no v1 colour`, () => {
      const t = parseTemplate(text);
      expect(t.canvas.background).toBe("#0A0F1F");
      expect(t.canvas.image).toBeTruthy();
      MetaSchema.parse({ formatVersion: 1, diagramType: "svg", source: "svg", defaultRevealMode: "animated", references: [], ...templateToMeta(t) });
      for (const a of templateAssets(t)) expect(fs.existsSync(`${DIR}/${n}/${a}`), a).toBe(true);
      expect(text.toUpperCase()).not.toContain("#B6FF3B");
      expect(text.toUpperCase()).not.toContain("#0A0B0F");
      const heads = Object.entries(t.elements).filter(([i, e]) => e.kind === "text" && /^(title(-\d)?|statement-\d)$/.test(i));
      for (const [i, e] of heads) expect((e as { font?: string }).font, i).toBe("serif");
    });
  }
});
