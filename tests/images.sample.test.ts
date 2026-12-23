import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseImageFolder, parseImageRoot, validateImageName } from "../src/model/images";

const dir = "samples/project/images";
const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const folders = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

describe("the sample project's own image folder", () => {
  it("describes every sub-folder in its root images.yaml, and only those", () => {
    const root = parseImageRoot(fs.readFileSync(`${dir}/images.yaml`, "utf8"));
    expect(Object.keys(root.folders).sort()).toEqual(folders);
    for (const d of Object.values(root.folders)) expect(d).not.toBe("");
  });
  it.each(folders)("%s lists every image in it, each with a description and tags", (folder) => {
    const sub = `${dir}/${folder}`;
    const meta = parseImageFolder(fs.readFileSync(`${sub}/images.yaml`, "utf8"));
    const files = fs.readdirSync(sub).filter((f) => IMAGE.test(f)).sort();
    expect(Object.keys(meta).sort()).toEqual(files);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      expect(validateImageName(f, "file")).toBeNull();
      expect(meta[f]!.description).not.toBe("");
      expect(meta[f]!.tags.length).toBeGreaterThan(1);
      expect(fs.statSync(`${sub}/${f}`).size).toBeGreaterThan(0);
    }
  });
  it("the light-background icons are SVG, tagged for light backgrounds", () => {
    const sub = `${dir}/light-background-icons`;
    const meta = parseImageFolder(fs.readFileSync(`${sub}/images.yaml`, "utf8"));
    expect(Object.keys(meta).length).toBeGreaterThanOrEqual(20);
    for (const [f, m] of Object.entries(meta)) {
      expect(f).toMatch(/\.svg$/);
      expect(m.tags).toContain("light-background");
    }
  });
  it("holds the 200 pictures extracted from the icons deck", () => {
    const total = folders.filter((f) => f !== "light-background-icons" && f !== "generated-icons").reduce((n, f) => n + fs.readdirSync(`${dir}/${f}`).filter((x) => IMAGE.test(x)).length, 0);
    expect(total).toBe(200);
  });
});
