import { describe, expect, it } from "vitest";
import { addImageFiles, assetNameFor, uniqueName } from "../src/ui/addImages";
import { MemoryRepository } from "../src/storage/memoryRepository";
import { emptyMeta } from "../src/model/presentation";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8];
const file = (name: string, bytes: number[] = PNG) => new File([new Uint8Array(bytes)], name);

describe("asset names", () => {
  it("makes a safe name from a file name and keeps the extension lower case", () => {
    expect(assetNameFor("My Photo (1).PNG")).toBe("My Photo -1-.png");
    expect(assetNameFor("../../etc/passwd.png")).toBe("etc-passwd.png");
    expect(assetNameFor(".png")).toBe("image.png");
  });
  it("adds a number until the name is free, ignoring case", () => {
    expect(uniqueName("a.png", [])).toBe("a.png");
    expect(uniqueName("a.png", ["A.PNG", "a-2.png"])).toBe("a-3.png");
  });
});

describe("addImageFiles", () => {
  const make = async () => {
    const repo = new MemoryRepository();
    await repo.create({ name: "p", source: "flowchart TD\n A", meta: emptyMeta() });
    return repo;
  };

  it("stores each image and returns a prop centred on the drop point, scaled to a quarter of the diagram", async () => {
    const repo = await make();
    const r = await addImageFiles(repo, "p", [file("logo.png")], { x: 100, y: 100 }, 400);
    expect(r.errors).toEqual([]);
    expect(await repo.listAssets("p")).toEqual(["logo.png"]);
    expect(r.props[0]).toMatchObject({ kind: "image", asset: "logo.png" });
    expect(r.props[0].w).toBeLessThanOrEqual(100);
  });

  it("does not overwrite an existing image of the same name", async () => {
    const repo = await make();
    await addImageFiles(repo, "p", [file("logo.png")], { x: 0, y: 0 }, 400);
    const r = await addImageFiles(repo, "p", [file("logo.png", [...PNG, 9])], { x: 0, y: 0 }, 400);
    expect(r.props[0].asset).toBe("logo-2.png");
    expect(await repo.listAssets("p")).toEqual(["logo-2.png", "logo.png"]);
  });

  it("reports files that are not usable by name, and still adds the good ones", async () => {
    const repo = await make();
    const r = await addImageFiles(repo, "p", [file("notes.txt", [104, 105]), file("fake.png", [104, 105, 106]), file("ok.png")], { x: 0, y: 0 }, 400);
    expect(r.props.map((p) => p.asset)).toEqual(["ok.png"]);
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toContain("notes.txt");
  });

  it("takes at most ten files", async () => {
    const repo = await make();
    const r = await addImageFiles(repo, "p", Array.from({ length: 12 }, (_, i) => file(`i${i}.png`)), { x: 0, y: 0 }, 400);
    expect(r.props).toHaveLength(10);
    expect(r.errors[0]).toContain("first 10");
  });
});
