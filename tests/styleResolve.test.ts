import { describe, expect, it } from "vitest";
import { isStyleName, resolveStyle, sameStyle, styleSource } from "../src/model/style/resolve";
import { emptyMeta, MetaSchema, parseMeta } from "../src/model/presentation";
import { parseProjectYaml, serializeProjectYaml } from "../src/model/project";
import { ProjectRepository } from "../src/storage/project";
import { FakeDir } from "./storage/fakeDir";

describe("resolveStyle", () => {
  it("a slide with no style follows the presentation, and no style anywhere is plain Mermaid", () => {
    expect(resolveStyle(undefined, "modern-dark-lime")).toBe("modern-dark-lime");
    expect(resolveStyle(undefined, undefined)).toBeNull();
    expect(resolveStyle(undefined, "none")).toBeNull();
    expect(resolveStyle(undefined, "  ")).toBeNull();
  });
  it("a slide's own style wins, and none turns the style off for that slide", () => {
    expect(resolveStyle("light-minimal", "modern-dark-lime")).toBe("light-minimal");
    expect(resolveStyle("light-minimal", undefined)).toBe("light-minimal");
    expect(resolveStyle("none", "modern-dark-lime")).toBeNull();
    expect(resolveStyle("NONE", "modern-dark-lime")).toBeNull();
    expect(resolveStyle("inherit", "modern-dark-lime")).toBe("modern-dark-lime");
  });
  it("says where the style comes from", () => {
    expect(styleSource("a", "b")).toBe("slide");
    expect(styleSource("none", "b")).toBe("slide");
    expect(styleSource(undefined, "b")).toBe("presentation");
    expect(styleSource(undefined, undefined)).toBe("none");
    expect(styleSource(undefined, "none")).toBe("none");
  });
  it("names are file-safe, never inherit, compared without case", () => {
    for (const ok of ["modern-dark-lime", "Brand 2.0", "a", "x_y"]) expect(isStyleName(ok), ok).toBe(true);
    for (const bad of ["", "../x", "a/b", "-lead", "inherit", "Inherit", "x".repeat(61), "tab\tx"]) expect(isStyleName(bad), bad).toBe(false);
    expect(sameStyle("Brand", "brand")).toBe(true);
    expect(sameStyle(undefined, "")).toBe(true);
  });
});

describe("Meta.style", () => {
  it("is absent in existing files and never written unless set", () => {
    expect(emptyMeta().style).toBeUndefined();
    expect(JSON.stringify(parseMeta(JSON.stringify(emptyMeta())))).not.toContain("style");
  });
  it("accepts a name or none, and rejects a bad name or inherit", () => {
    const m = (style: unknown) => ({ ...emptyMeta(), style });
    expect(MetaSchema.parse(m("light-minimal")).style).toBe("light-minimal");
    expect(MetaSchema.parse(m("none")).style).toBe("none");
    for (const bad of ["../etc", "inherit", "", 3]) expect(() => MetaSchema.parse(m(bad)), String(bad)).toThrow();
  });
});

describe("presentation.yaml style", () => {
  const base = { title: "T", description: "", notes: "", tags: [] as string[] };
  it("round-trips, and is left out when there is none", () => {
    expect(parseProjectYaml(serializeProjectYaml({ ...base, style: "brand-example" }), "x").style).toBe("brand-example");
    expect(parseProjectYaml(serializeProjectYaml({ ...base, style: "none" }), "x").style).toBe("none");
    expect(serializeProjectYaml(base)).not.toContain("style");
    expect(parseProjectYaml(serializeProjectYaml(base), "x")).toEqual(base);
  });
  it("ignores a style that is not a valid name", () => {
    expect(parseProjectYaml("title: T\nstyle: ../x\n", "x").style).toBeUndefined();
    expect(parseProjectYaml("title: T\nstyle: inherit\n", "x").style).toBeUndefined();
  });
});

describe("storage", () => {
  const setup = async () => {
    const repo = new ProjectRepository(new FakeDir());
    const s = await repo.createSection("S");
    const p = await repo.createPresentation(s, "P");
    await repo.createSlide(s, p, "intro");
    return { repo, s, p };
  };
  it("keeps the presentation's style in presentation.yaml, with the other details", async () => {
    const { repo, s, p } = await setup();
    const meta = await repo.readPresentation(s, p);
    expect(meta.style).toBeUndefined();
    await repo.writePresentation(s, p, { ...meta, style: "modern-dark-lime", tags: ["a"] });
    expect(await repo.readPresentation(s, p)).toMatchObject({ style: "modern-dark-lime", tags: ["a"] });
  });
  it("sets, replaces and removes a slide's own style without touching the rest", async () => {
    const { repo, s, p } = await setup();
    const style = async () => (await (await repo.slideRepo(s, p)).get("intro")).presentation.meta.style;
    await repo.setSlideStyle(s, p, "intro", "light-minimal");
    expect(await style()).toBe("light-minimal");
    await repo.setSlideStyle(s, p, "intro", "none");
    expect(await style()).toBe("none");
    await repo.setSlideStyle(s, p, "intro", undefined);
    expect(await style()).toBeUndefined();
    await expect(repo.setSlideStyle(s, p, "intro", "../x")).rejects.toMatchObject({ code: "name-invalid" });
  });
});

import { checkThemeText, copyOfBundled, findRaw, rawThemes, starterStyle, styleFileName, styleNameOf, validateStyleName } from "../src/model/style/library";
import { loadTheme } from "../src/model/style/theme";

describe("style library", () => {
  it("names files <name>.theme.json and reads the name back", () => {
    expect(styleFileName("Brand 2")).toBe("Brand 2.theme.json");
    expect(styleNameOf("Brand 2.theme.json")).toBe("Brand 2");
    expect(styleNameOf("notes.txt")).toBeNull();
    expect(styleNameOf("../x.theme.json")).toBeNull();
  });
  it("refuses taken, bundled and reserved names", () => {
    expect(validateStyleName("Mine", ["other"])).toBeNull();
    expect(validateStyleName("", [])).toMatch(/name/);
    expect(validateStyleName("modern-dark-lime", [])).toMatch(/exists/);
    expect(validateStyleName("MINE", ["mine"])).toMatch(/exists/);
    expect(validateStyleName("none", [])).toMatch(/reserved/);
    expect(validateStyleName("a/b", [])).toMatch(/letters/);
  });
  it("checks the JSON, then the theme, and points at the line", () => {
    const bad = checkThemeText('{\n  "a": 1,\n  "b": \n}', []);
    expect(bad.ok).toBe(false);
    expect(bad.error!.message).toMatch(/Not valid JSON/);
    expect(bad.error!.line).toBeGreaterThanOrEqual(3);
    expect(checkThemeText("[1]", []).error!.message).toMatch(/object/);
    expect(checkThemeText("{}", []).error!.message).toMatch(/Invalid theme/);
  });
  it("starters and copies are valid themes, and extends finds another project style", () => {
    const starter = starterStyle("Mine", "light-minimal");
    const c = checkThemeText(starter, []);
    expect(c.ok).toBe(true);
    expect((c.loaded!.theme.tones.go as { color: string }).color).toBe("#FF8A1F");
    expect(checkThemeText(copyOfBundled("brand-example", "Brand copy"), []).ok).toBe(true);
    const files = [{ name: "Mine", text: starter }];
    const child = JSON.stringify({ schemaVersion: 1, meta: { name: "Child", extends: "mine" } });
    expect(checkThemeText(child, files).ok).toBe(true);
    expect(checkThemeText(JSON.stringify({ meta: { name: "x", extends: "ghost" } }), files).error!.message).toMatch(/not found/);
    expect(Object.keys(rawThemes([...files, { name: "Broken", text: "{" }]))).toEqual(["Mine"]);
    expect(findRaw("MODERN-DARK-LIME", files)).toBeDefined();
    expect(loadTheme(findRaw("mine", files)!, (n) => findRaw(n, files)).theme.meta.name).toBe("Mine");
  });
  it("editing a style does not make it extend itself", () => {
    const files = [{ name: "Mine", text: starterStyle("Mine", "modern-dark-lime") }];
    const cyc = JSON.stringify({ meta: { name: "Mine", extends: "Mine" } });
    expect(checkThemeText(cyc, files, "Mine").ok).toBe(false);
  });
});
