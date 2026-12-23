import { describe, expect, it } from "vitest";
import { effectiveTags, imageSearchEntry, isImageFile, parseImageFolder, parseImageRoot, serializeImageFolder, serializeImageRoot, validateImageName } from "../src/model/images";
import { searchEntries } from "../src/model/project";

describe("image folder yaml", () => {
  it("round-trips the root: description, tags for all images, and folder descriptions", () => {
    const m = { description: "Shared: icons", tags: ["shared", "icons"], folders: { icons: "Flat icons", "Big pictures": 'say "hi"' } };
    expect(parseImageRoot(serializeImageRoot(m))).toEqual(m);
  });
  it("round-trips a sub-folder's images, including names with dots and spaces", () => {
    const m = { "db v2.svg": { description: "A database", tags: ["data", "storage"] }, "a.png": { description: "", tags: [] } };
    expect(parseImageFolder(serializeImageFolder(m))).toEqual(m);
  });
  it("reads hand-written yaml: comments, plain text, block tag lists", () => {
    const text = `# mine\ndescription: Plain words # trailing\ntags:\n  - one\n  - two\nfolders:\n  icons: Flat icons\n`;
    expect(parseImageRoot(text)).toEqual({ description: "Plain words", tags: ["one", "two"], folders: { icons: "Flat icons" } });
    expect(parseImageFolder("images:\n  a.png:\n    description: hi\n    tags: [x, y]\n")).toEqual({ "a.png": { description: "hi", tags: ["x", "y"] } });
  });
  it("gives empty metadata for missing or empty files", () => {
    expect(parseImageRoot(null)).toEqual({ description: "", tags: [], folders: {} });
    expect(parseImageFolder("")).toEqual({});
    expect(parseImageFolder(serializeImageFolder({}))).toEqual({});
  });
});

describe("image names and search", () => {
  it("accepts the image formats and rejects other files", () => {
    for (const f of ["a.png", "a.JPG", "a.jpeg", "a.gif", "a.webp", "a.svg", "a.avif"]) expect(isImageFile(f)).toBe(true);
    for (const f of ["a.txt", "images.yaml", ".hidden.png", "png"]) expect(isImageFile(f)).toBe(false);
    expect(validateImageName("a/b.png", "file")).not.toBeNull();
    expect(validateImageName("note.txt", "file")).not.toBeNull();
    expect(validateImageName("icons", "folder")).toBeNull();
  });
  it("finds an image by its own tags, the whole folder's tags and its folder's description", () => {
    const root = { description: "", tags: ["shared"], folders: { icons: "Flat architecture symbols" } };
    const e = imageSearchEntry(root, "icons", "db.svg", { description: "Blue cylinder", tags: ["database"] });
    expect(effectiveTags(root, ["database"])).toEqual(["database", "shared"]);
    for (const q of ["database", "shared", "cylinder", "architecture"]) expect(searchEntries([e], q)).toHaveLength(1);
    expect(searchEntries([e], "nothing")).toHaveLength(0);
  });
});
