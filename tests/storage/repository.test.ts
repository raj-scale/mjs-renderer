import { describe, expect, it } from "vitest";
import { libraryContract } from "./contract";
import { FakeDir } from "./fakeDir";
import { MemoryRepository } from "../../src/storage/memoryRepository";
import { FsRepository } from "../../src/storage/fsRepository";
import { LibraryError } from "../../src/storage/repository";
import { createGroup, emptyMeta, emptySvgMeta, type Presentation } from "../../src/model/presentation";

libraryContract("MemoryRepository", () => new MemoryRepository());
libraryContract("FsRepository on a fake directory", () => new FsRepository(new FakeDir()));

const pres = (name: string): Presentation => ({
  name,
  source: "flowchart TD\n A --> B",
  meta: createGroup(emptyMeta(), "g", ["n:A"], "g1"),
});

describe("FsRepository on-disk layout and statuses", () => {
  it("writes a plain .mmd with the source and a readable, versioned .json", async () => {
    const dir = new FakeDir();
    await new FsRepository(dir).create(pres("checkout-flow"));
    expect([...dir.files.keys()].sort()).toEqual(["checkout-flow.json", "checkout-flow.mmd"]);
    expect(dir.files.get("checkout-flow.mmd")!.data).toBe("flowchart TD\n A --> B");
    const json = dir.files.get("checkout-flow.json")!.data;
    expect(JSON.parse(json).formatVersion).toBe(1);
    expect(json).toContain("\n  "); // pretty printed
  });

  it("writes the .mmd before the .json and leaves a usable lone .mmd if the second write fails", async () => {
    const dir = new FakeDir();
    dir.failWriteFor = "flow.json";
    const repo = new FsRepository(dir);
    await expect(repo.create(pres("flow"))).rejects.toThrow("disk full");
    expect([...dir.files.keys()]).toEqual(["flow.mmd"]);
    expect(await repo.list()).toMatchObject([{ name: "flow", status: "no-metadata", groupCount: 0 }]);
  });

  it("adopts a lone .mmd as a presentation with no groups", async () => {
    const dir = new FakeDir();
    dir.put("existing.mmd", "flowchart TD\n X --> Y");
    const repo = new FsRepository(dir);
    expect(await repo.list()).toMatchObject([{ name: "existing", status: "no-metadata" }]);
    const { presentation, lastModified } = await repo.get("existing");
    expect(presentation.meta.groups).toEqual([]);
    await repo.save(presentation, lastModified);
    expect([...dir.files.keys()].sort()).toEqual(["existing.json", "existing.mmd"]);
  });

  it("flags a .json without its .mmd, and ignores unrelated .json files", async () => {
    const dir = new FakeDir();
    const repo = new FsRepository(dir);
    await repo.create(pres("flow"));
    dir.files.delete("flow.mmd");
    dir.put("package.json", '{"name":"x"}');
    expect(await repo.list()).toMatchObject([{ name: "flow", status: "missing-source" }]);
    await expect(repo.get("flow")).rejects.toMatchObject({ code: "missing-source" });
    await repo.delete("flow");
    expect([...dir.files.keys()]).toEqual(["package.json"]);
  });

  it("reports invalid and unknown-version metadata as unreadable and never overwrites it", async () => {
    const dir = new FakeDir();
    const repo = new FsRepository(dir);
    dir.put("bad.mmd", "flowchart TD\n A --> B");
    dir.put("bad.json", "{ nope");
    dir.put("future.mmd", "flowchart TD\n A --> B");
    dir.put("future.json", JSON.stringify({ ...emptyMeta(), formatVersion: 2 }));
    const list = await repo.list();
    expect(list.find((e) => e.name === "bad")).toMatchObject({ status: "unreadable", message: "Not valid JSON." });
    expect(list.find((e) => e.name === "future")!.message).toContain("Unknown format version");
    await expect(repo.get("bad")).rejects.toMatchObject({ code: "unreadable" });
    const before = dir.files.get("bad.json")!.data;
    await expect(repo.save(pres("bad"), 0)).rejects.toBeInstanceOf(LibraryError);
    expect(dir.files.get("bad.json")!.data).toBe(before);
  });

  it("detects edits made outside the app", async () => {
    const dir = new FakeDir();
    const repo = new FsRepository(dir);
    const t = await repo.create(pres("flow"));
    dir.put("flow.mmd", "flowchart TD\n edited --> outside");
    await expect(repo.save(pres("flow"), t)).rejects.toMatchObject({ code: "conflict" });
  });

  it("ignores directories, other extensions, and names it cannot manage", async () => {
    const dir = new FakeDir();
    dir.put("notes.txt", "x");
    dir.put(".hidden.mmd", "flowchart TD\n A --> B");
    dir.put("bad%name.mmd", "flowchart TD\n A --> B");
    expect(await new FsRepository(dir).list()).toEqual([]);
  });
});

describe("FsRepository with SVG files", () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="a" width="5" height="5"/></svg>';

  it("writes a plain .svg with the source, and a .json that says source svg", async () => {
    const dir = new FakeDir();
    await new FsRepository(dir).create({ name: "picture", source: SVG, meta: emptySvgMeta() });
    expect([...dir.files.keys()].sort()).toEqual(["picture.json", "picture.svg"]);
    expect(dir.files.get("picture.svg")!.data).toBe(SVG);
    expect(JSON.parse(dir.files.get("picture.json")!.data).source).toBe("svg");
  });

  it("never writes a source field for Mermaid presentations", async () => {
    const dir = new FakeDir();
    await new FsRepository(dir).create(pres("flow"));
    expect(dir.files.get("flow.json")!.data).not.toContain('"source"');
  });

  it("adopts a lone .svg as an SVG presentation with no groups", async () => {
    const dir = new FakeDir();
    dir.put("lone.svg", SVG);
    const repo = new FsRepository(dir);
    expect(await repo.list()).toMatchObject([{ name: "lone", source: "svg", status: "no-metadata", groupCount: 0 }]);
    const { presentation } = await repo.get("lone");
    expect(presentation.source).toBe(SVG);
    expect(presentation.meta).toEqual(emptySvgMeta());
  });

  it("reports a .mmd and an .svg with the same name instead of picking one", async () => {
    const dir = new FakeDir();
    dir.put("twin.mmd", "flowchart TD\n A --> B");
    dir.put("twin.svg", SVG);
    const repo = new FsRepository(dir);
    expect(await repo.list()).toMatchObject([{ name: "twin", status: "unreadable", message: expect.stringContaining("Both twin.mmd and twin.svg") }]);
    await expect(repo.get("twin")).rejects.toMatchObject({ code: "unreadable" });
    await expect(repo.save({ name: "twin", source: SVG, meta: emptySvgMeta() }, 0)).rejects.toMatchObject({ code: "unreadable" });
  });

  it("explains a .json that disagrees with the diagram file", async () => {
    const dir = new FakeDir();
    dir.put("a.svg", SVG);
    dir.put("a.json", JSON.stringify(emptyMeta())); // no "source": "svg"
    const repo = new FsRepository(dir);
    expect(await repo.list()).toMatchObject([{ name: "a", status: "unreadable", message: expect.stringContaining('"source": "svg"') }]);
    await expect(repo.get("a")).rejects.toMatchObject({ code: "unreadable" });

    dir.put("b.mmd", "flowchart TD\n A --> B");
    dir.put("b.json", JSON.stringify(emptySvgMeta()));
    await expect(repo.get("b")).rejects.toMatchObject({ code: "unreadable" });
  });

  it("a .json without its diagram names the missing file by kind", async () => {
    const dir = new FakeDir();
    dir.put("gone.json", JSON.stringify(emptySvgMeta()));
    const repo = new FsRepository(dir);
    expect(await repo.list()).toMatchObject([{ name: "gone", source: "svg", status: "missing-source", message: "gone.svg is missing." }]);
    await expect(repo.get("gone")).rejects.toThrow("gone.svg is missing");
  });

  it("refuses to save an SVG presentation over a Mermaid one", async () => {
    const dir = new FakeDir();
    const repo = new FsRepository(dir);
    const t = await repo.create(pres("flow"));
    await expect(repo.save({ name: "flow", source: SVG, meta: emptySvgMeta() }, t)).rejects.toMatchObject({ code: "conflict" });
  });

  it("deletes both files of an SVG presentation", async () => {
    const dir = new FakeDir();
    const repo = new FsRepository(dir);
    await repo.create({ name: "picture", source: SVG, meta: emptySvgMeta() });
    await repo.delete("picture");
    expect([...dir.files.keys()]).toEqual([]);
  });
});
