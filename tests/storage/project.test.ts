import { describe, expect, it } from "vitest";
import { ProjectRepository } from "../../src/storage/project";
import { LibraryError } from "../../src/storage/repository";
import { FakeDir } from "./fakeDir";

const make = () => {
  const root = new FakeDir();
  return { root, repo: new ProjectRepository(root) };
};
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof LibraryError ? e.code : "other";
  }
};

describe("sections", () => {
  it("number themselves in sequence and write section.md", async () => {
    const { repo, root } = make();
    expect(await repo.createSection("Revenue leakage")).toBe("01-Revenue-leakage");
    expect(await repo.createSection("Fraud")).toBe("02-Fraud");
    expect((await repo.listSections()).map((s) => [s.folder, s.title])).toEqual([["01-Revenue-leakage", "Revenue leakage"], ["02-Fraud", "Fraud"]]);
    expect(root.dirs.get("02-Fraud")!.files.get("section.md")!.data).toContain("title: Fraud");
  });
  it("take a number the user gives, and keep the list in number order", async () => {
    const { repo } = make();
    await repo.createSection("Last", 20);
    await repo.createSection("First", 5);
    expect((await repo.listSections()).map((s) => s.folder)).toEqual(["05-First", "20-Last"]);
    expect(await repo.nextSectionNumber()).toBe(21);
  });
  it("refuse a number that is used, however the name differs", async () => {
    const { repo } = make();
    await repo.createSection("One", 3);
    expect(await code(repo.createSection("Other", 3))).toBe("name-taken");
    expect(await code(repo.createSection("Bad", 100))).toBe("name-taken");
    expect(await code(repo.createSection("???"))).toBe("name-invalid");
  });
  it("read and write their metadata without renaming the folder", async () => {
    const { repo } = make();
    const f = await repo.createSection("Fraud");
    await repo.writeSection(f, { title: "Fraud and abuse", description: "d", notes: "n", tags: ["fraud", "abuse"] });
    expect(await repo.readSection(f)).toEqual({ title: "Fraud and abuse", description: "d", notes: "n", tags: ["fraud", "abuse"] });
    expect((await repo.listSections())[0]).toMatchObject({ folder: "01-Fraud", title: "Fraud and abuse" });
  });
  it("ignore folders that do not follow the scheme, and delete with what is inside", async () => {
    const { repo, root } = make();
    await root.getDirectoryHandle("notes", { create: true });
    const f = await repo.createSection("A");
    await repo.createPresentation(f, "P");
    await repo.deleteSection(f);
    expect(await repo.listSections()).toEqual([]);
    await repo.deleteSection(f); // gone already: not an error
  });
});

describe("presentations", () => {
  it("number themselves inside their section only", async () => {
    const { repo } = make();
    const a = await repo.createSection("A");
    const b = await repo.createSection("B");
    expect(await repo.createPresentation(a, "Intro")).toBe("01-Intro");
    expect(await repo.createPresentation(a, "Deep dive")).toBe("02-Deep-dive");
    expect(await repo.createPresentation(b, "Intro")).toBe("01-Intro");
    expect(await code(repo.createPresentation(a, "Other", 2))).toBe("name-taken");
    expect((await repo.listPresentations(a)).map((p) => [p.folder, p.title])).toEqual([["01-Intro", "Intro"], ["02-Deep-dive", "Deep dive"]]);
  });
  it("fail clearly in a section that is not there", async () => {
    const { repo } = make();
    expect(await code(repo.createPresentation("09-None", "x"))).toBe("not-found");
  });
});

describe("slides", () => {
  const setup = async () => {
    const { repo, root } = make();
    const s = await repo.createSection("S");
    const p = await repo.createPresentation(s, "P");
    return { repo, root, s, p };
  };
  it("are added last and listed in the saved order", async () => {
    const { repo, s, p } = await setup();
    await repo.createSlide(s, p, "intro");
    await repo.createSlide(s, p, "middle");
    await repo.createSlide(s, p, "end");
    expect((await repo.slides(s, p)).names).toEqual(["intro", "middle", "end"]);
    await repo.writeOrder(s, p, ["end", "intro", "middle"]);
    expect((await repo.slides(s, p)).entries.map((e) => e.name)).toEqual(["end", "intro", "middle"]);
    expect((await repo.listPresentations(s))[0]!.slides).toBe(3);
  });
  it("keep a sensible order when files change outside the app", async () => {
    const { repo, root, s, p } = await setup();
    await repo.createSlide(s, p, "a");
    await repo.createSlide(s, p, "b");
    const dir = root.dirs.get(s)!.dirs.get(p)!;
    dir.files.delete("a.json");
    dir.files.delete("a.mmd");
    dir.put("c.mmd", "flowchart TD\nA-->B");
    expect((await repo.slides(s, p)).names).toEqual(["b", "c"]);
  });
  it("do not see the order file as a slide, and refuse its name", async () => {
    const { repo, s, p } = await setup();
    expect(await code(repo.createSlide(s, p, "presentation"))).toBe("name-invalid");
    expect((await repo.slides(s, p)).names).toEqual([]);
  });
  it("are removed from the order too", async () => {
    const { repo, s, p } = await setup();
    await repo.createSlide(s, p, "a");
    await repo.createSlide(s, p, "b");
    await repo.deleteSlide(s, p, "a");
    expect((await repo.slides(s, p)).names).toEqual(["b"]);
  });
  it("can be svg slides", async () => {
    const { repo, s, p } = await setup();
    await repo.createSlide(s, p, "pic", { kind: "svg", source: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'/>" });
    expect((await repo.slides(s, p)).entries[0]).toMatchObject({ name: "pic", source: "svg" });
  });
});

describe("templates", () => {
  it("are folders under templates/, each with a template.yaml, and the section scan ignores them", async () => {
    const { repo, root } = make();
    await repo.createSection("Sales");
    expect(await repo.createTemplate("Timeline infographic")).toBe("timeline-infographic");
    expect(root.dirs.get("templates")!.dirs.get("timeline-infographic")!.files.get("template.yaml")!.data).toContain('"title": "Timeline infographic"');
    expect((await repo.listTemplates()).map((t) => t.folder)).toEqual(["timeline-infographic"]);
    expect((await repo.listSections()).map((s) => s.folder)).toEqual(["01-Sales"]);
    expect(await repo.otherFolders()).toEqual([]);
    expect(await code(repo.createTemplate("timeline Infographic"))).toBe("name-taken");
  });
  it("make a slide with the template's props, background and a copy of its images", async () => {
    const { repo, root } = make();
    await repo.createSection("S");
    const folder = await repo.createPresentation("01-S", "P");
    const t = (await repo.readTemplate((await repo.createTemplate("Card"))));
    t.elements.card = { kind: "shape", form: "rect", x: 10, y: 10, w: 100, h: 50, fill: "#ffffff" };
    t.elements.pic = { kind: "image", x: 0, y: 0, w: 20, h: 20, asset: "pic.png", alt: "" };
    await repo.writeTemplate("card", t);
    await expect(repo.createSlideFromTemplate("01-S", folder, "one", "card")).rejects.toThrow(/pic.png/); // the image is not in the folder yet
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    await repo.writeTemplateAsset("card", "pic.png", png);
    await repo.createSlideFromTemplate("01-S", folder, "one", "card");
    const pdir = root.dirs.get("01-S")!.dirs.get(folder)!;
    expect(pdir.files.has("one.svg")).toBe(true);
    expect(pdir.dirs.get("one.assets")!.files.has("pic.png")).toBe(true);
    const meta = JSON.parse(pdir.files.get("one.json")!.data as string);
    expect(meta.props.map((p: { id: string }) => p.id)).toEqual(["card", "pic"]);
    expect((await repo.slides("01-S", folder)).names).toEqual(["one"]);
  });
});

describe("styles", () => {
  it("are files in styles/, listed by name, and the folder is not an 'other folder'", async () => {
    const { repo, root } = make();
    expect(await repo.readStyles()).toEqual([]);
    await repo.createStyle("Mine", "{}");
    await repo.createStyle("Brand 2", '{"a":1}');
    root.dirs.get("styles")!.put("readme.txt", "x");
    expect((await repo.readStyles()).map((s) => s.name)).toEqual(["Brand 2", "Mine"]);
    expect(await repo.otherFolders()).toEqual([]);
    expect(root.dirs.get("styles")!.files.has("Mine.theme.json")).toBe(true);
  });
  it("refuse a taken, bundled or invalid name, replace text, and delete", async () => {
    const { repo } = make();
    await repo.createStyle("Mine", "{}");
    expect(await code(repo.createStyle("mine", "{}"))).toBe("name-taken");
    expect(await code(repo.createStyle("modern-dark-lime", "{}"))).toBe("name-taken");
    expect(await code(repo.createStyle("a/b", "{}"))).toBe("name-invalid");
    await repo.writeStyle("Mine", '{"x":2}');
    expect((await repo.readStyles())[0]!.text).toBe('{"x":2}');
    expect(await code(repo.writeStyle("Ghost", "{}"))).toBe("not-found");
    await repo.deleteStyle("Mine");
    await repo.deleteStyle("Mine");
    expect(await repo.readStyles()).toEqual([]);
  });
});

describe("stories", () => {
  it("take the next number across presentation folders and stories, and pair with the folder of the same name", async () => {
    const { repo, root } = make();
    const sec = await repo.createSection("S");
    const name = await repo.createStory(sec, "Set the stage");
    expect(name).toBe("01-Set-the-stage");
    expect(await repo.createStory(sec, "Next")).toBe("02-Next");
    expect(await repo.createPresentation(sec, "Other")).toBe("03-Other");
    expect(await repo.createStory(sec, "Fourth")).toBe("04-Fourth");
    expect(root.dirs.get(sec)!.files.get("01-Set-the-stage.story.md")!.data).toContain("# Name\n01-Set-the-stage");
    expect((await repo.listStories(sec)).map((s) => [s.name, s.title, s.presentation])).toEqual([["01-Set-the-stage", "Set the stage", false], ["02-Next", "Next", false], ["04-Fourth", "Fourth", false]]);
    expect(await repo.createPresentation(sec, "Set the stage", 1)).toBe("01-Set-the-stage");
    expect((await repo.listStories(sec))[0]!.presentation).toBe(true);
  });
  it("save what is written and refuse a name that does not match the file", async () => {
    const { repo } = make();
    const sec = await repo.createSection("S");
    const name = await repo.createStory(sec, "T");
    const s = await repo.readStory(sec, name);
    s.episode = "About **it**.";
    s.scenes[0]!.title = "One";
    await repo.writeStory(sec, name, s);
    expect((await repo.readStory(sec, name)).episode).toBe("About **it**.");
    expect(await code(repo.writeStory(sec, name, { ...s, name: "02-other" }))).toBe("name-invalid");
    expect(await code(repo.writeStory(sec, name, { ...s, title: "" }))).toBe("name-invalid");
    expect(await code(repo.readStory(sec, "09-none"))).toBe("not-found");
    await repo.deleteStory(sec, name);
    expect(await repo.listStories(sec)).toEqual([]);
  });
});

describe("a new project", () => {
  it("gets the title-slide templates once, when project.yaml is first written", async () => {
    const { repo } = make();
    await repo.writeProject({ ...(await repo.readProject()), title: "Fresh" });
    const t = await repo.listTemplates();
    expect(t.map((x) => x.folder)).toEqual(expect.arrayContaining(["title-slide-dark", "title-slide-light"]));
    await repo.deleteTemplate("title-slide-light");
    await repo.writeProject({ ...(await repo.readProject()), title: "Fresh again" });
    expect((await repo.listTemplates()).map((x) => x.folder)).not.toContain("title-slide-light");
  });
});
