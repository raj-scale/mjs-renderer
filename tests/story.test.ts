import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newStory, parseStory, serializeStory, validateStory, storyNameOf, storyFile, slideForPage } from "../src/model/story";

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
  it("keeps the slide a page names, and finds a slide by the page title otherwise", () => {
    const s = newStory("T", 1, "01-t");
    s.scenes = [{ title: "S", summary: "", pages: [{ title: "The rewrite", onScreen: ["a"], footnote: "", slide: "05-x" }, { title: "Checking each chat", onScreen: ["b"], footnote: "" }] }];
    const back = parseStory(serializeStory(s));
    expect(back.scenes[0]!.pages[0]!.slide).toBe("05-x");
    expect(back.scenes[0]!.pages[1]!.slide).toBeUndefined();
    expect(serializeStory(s)).toContain("**Slide**\n05-x");
    const slides = ["00-title", "05-x", "06-the-rewrite", "08-checking-each-chat"];
    expect(slideForPage(back.scenes[0]!.pages[0]!, slides)).toBe("05-x");
    expect(slideForPage({ ...back.scenes[0]!.pages[0]!, slide: "gone" }, slides)).toBe("06-the-rewrite");
    expect(slideForPage(back.scenes[0]!.pages[1]!, slides)).toBe("08-checking-each-chat");
    expect(slideForPage({ title: "Nothing like it", onScreen: [], footnote: "" }, slides)).toBeNull();
    expect(slideForPage({ title: "", onScreen: [], footnote: "" }, slides)).toBeNull();
  });
});

describe("walkthroughs", () => {
  it("round-trip with their description, objectives, references, suggestion mark and slide", () => {
    const s = newStory("T", 1, "01-t");
    s.scenes = [{ title: "S", summary: "why", pages: [{ title: "P", onScreen: ["a"], footnote: "" }], walkthroughs: [
      { title: "The notebook", description: "Show how the numbers are made.", objectives: ["Run the notebook", "Read a chart"], references: ["Notebook 01", "The survey table"], suggested: true },
      { title: "The tool", description: "", objectives: [], references: ["Dashboard"], slide: "09-the-tool" },
    ] }];
    const text = serializeStory(s);
    expect(text).toContain("#### Walkthrough 1.1: The notebook");
    expect(text).toContain("**Suggested**");
    const back = parseStory(text);
    expect(back.scenes[0]!.pages).toHaveLength(1);
    expect(back.scenes[0]!.walkthroughs).toEqual([
      { title: "The notebook", description: "Show how the numbers are made.", objectives: ["Run the notebook", "Read a chart"], references: ["Notebook 01", "The survey table"], suggested: true },
      { title: "The tool", description: "", objectives: [], references: ["Dashboard"], slide: "09-the-tool" },
    ]);
    expect(serializeStory(back)).toBe(text);
  });
  it("a scene without walkthroughs has none after a round trip", () => {
    const back = parseStory(serializeStory(newStory("T", 1, "01-t")));
    expect(back.scenes[0]!.walkthroughs).toBeUndefined();
  });
});
