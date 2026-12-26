import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newStory, parseStory, serializeStory, validateStory, storyNameOf, storyFile } from "../src/model/story";

const sample = readFileSync("samples/project/09-Story-sample/01-acmehome-set-the-stage.story.md", "utf8");

describe("story files", () => {
  it("round-trip through the template's headings", () => {
    const s = parseStory(sample);
    expect(s.title).toBe("Acme Home: Set the stage");
    expect(s.name).toBe("01-acmehome-set-the-stage");
    expect(s.scenes).toHaveLength(4);
    expect(s.scenes[0]!.pages[1]!.footnote).toBe("Product data comes from the open source WANDS dataset.");
    expect(s.scenes[0]!.pages[0]!.onScreen).toHaveLength(3);
    expect(s.scenes[2]!.pages).toHaveLength(0);
    expect(parseStory(serializeStory(s))).toEqual(s);
  });
  it("numbers scenes and pages itself", () => {
    const s = newStory("Tour", 3, "03-tour");
    s.scenes = [{ title: "A", summary: "Why.", pages: [{ title: "x", onScreen: ["one", "two"], footnote: "" }] }, { title: "B", summary: "", pages: [{ title: "y", onScreen: [], footnote: "note" }] }];
    const text = serializeStory(s);
    expect(text).toContain("## Scene 1: A");
    expect(text).toContain("#### Page 1.1: x");
    expect(text).toContain("## Scene 2: B");
    expect(text).toContain("#### Page 2.1: y");
    expect(text).toContain("**On screen**\n* one\n* two");
    expect(text).toContain("**Footnote**\nnote");
    expect(text).toContain("# Prefix\n03");
  });
  it("keeps inline Markdown as written", () => {
    const s = newStory("T", 1, "01-t");
    s.episode = "A **bold** and *italic* and `code`.";
    expect(parseStory(serializeStory(s)).episode).toBe(s.episode);
  });
  it("reads a hand-written file: dashes, extra text, the template's own title, tabs of blank lines", () => {
    const s = parseStory("# Story template\n\nIntro.\n\n# Title\nT\n\n# Name\n02-x\n\n## Scene: One\nWhy\n\nmore why\n\n#### Page 1: P\n**On screen** (one per click)\n- a\n- b\n   continued\n\n**Footnote** inline\n");
    expect(s.title).toBe("T");
    expect(s.scenes[0]!.title).toBe("One");
    expect(s.scenes[0]!.summary).toBe("Why\n\nmore why");
    expect(s.scenes[0]!.pages[0]!.onScreen).toEqual(["a", "b continued"]);
    expect(s.scenes[0]!.pages[0]!.footnote).toBe("inline");
  });
  it("is valid only with a title and a name that matches the file", () => {
    const s = newStory("T", 1, "01-t");
    expect(validateStory(s, "01-t")).toBeNull();
    expect(validateStory(s, "02-t")).toMatch(/must match/);
    expect(validateStory({ ...s, title: " " }, "01-t")).toMatch(/title/);
    expect(validateStory(s, "t")).toMatch(/NN-name/);
  });
  it("names files", () => {
    expect(storyFile("01-a")).toBe("01-a.story.md");
    expect(storyNameOf("01-a.story.md")).toBe("01-a");
    expect(storyNameOf("section.md")).toBeNull();
  });
});
