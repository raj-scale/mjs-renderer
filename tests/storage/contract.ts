import { beforeEach, describe, expect, it } from "vitest";
import { LibraryError, type LibraryRepository } from "../../src/storage/repository";
import { createGroup, emptyMeta, emptySvgMeta, type Presentation } from "../../src/model/presentation";

const pres = (name: string, source = "flowchart TD\n A --> B"): Presentation => ({
  name,
  source,
  meta: createGroup(emptyMeta(), "g", ["n:A"], "g1"),
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="a" width="5" height="5"/></svg>';
const svgPres = (name: string, source = SVG): Presentation => ({ name, source, meta: createGroup(emptySvgMeta(), "g", ["g:a"], "g1") });

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof LibraryError ? e.code : "other";
  }
  return "none";
};

/** Behaviour every LibraryRepository must have. */
export function libraryContract(label: string, make: () => LibraryRepository) {
  describe(`LibraryRepository contract: ${label}`, () => {
    let repo: LibraryRepository;
    beforeEach(() => void (repo = make()));

    it("starts empty", async () => {
      expect(await repo.list()).toEqual([]);
    });

    it("creates, then gets back the same data", async () => {
      await repo.create(pres("flow"));
      const { presentation } = await repo.get("flow");
      expect(presentation).toEqual(pres("flow"));
      expect(await repo.exists("flow")).toBe(true);
    });

    it("lists name, group count, and status", async () => {
      await repo.create(pres("flow"));
      expect(await repo.list()).toMatchObject([{ name: "flow", status: "ok", groupCount: 1 }]);
    });

    it("rejects invalid names", async () => {
      for (const bad of ["", "a/b", "..", ".x"]) expect(await code(repo.create(pres(bad))), bad).toBe("name-invalid");
    });

    it("rejects a duplicate name, ignoring case", async () => {
      await repo.create(pres("Flow"));
      expect(await code(repo.create(pres("flow")))).toBe("name-taken");
      expect(await repo.exists("FLOW")).toBe(true);
      expect((await repo.get("fLoW")).presentation.name).toBe("Flow");
    });

    it("saves over an existing presentation", async () => {
      const t = await repo.create(pres("flow"));
      const t2 = await repo.save(pres("flow", "flowchart LR\n X --> Y"), t);
      expect(t2).toBeGreaterThanOrEqual(t);
      const got = await repo.get("flow");
      expect(got.presentation.source).toContain("X --> Y");
      expect(got.lastModified).toBe(t2);
    });

    it("rejects a save when the files changed since they were loaded", async () => {
      const t = await repo.create(pres("flow"));
      await repo.save(pres("flow", "flowchart TD\n C --> D"), t);
      expect(await code(repo.save(pres("flow"), t))).toBe("conflict");
    });

    it("cannot save something that was never created", async () => {
      expect(await code(repo.save(pres("nope"), 0))).toBe("not-found");
    });

    it("lists newest first", async () => {
      await repo.create(pres("old"));
      await repo.create(pres("mid"));
      const t = await repo.create(pres("new"));
      await repo.save(pres("old", "flowchart TD\n Q --> R"), (await repo.get("old")).lastModified);
      const names = (await repo.list()).map((e) => e.name);
      expect(names[0]).toBe("old");
      expect(names).toHaveLength(3);
      expect(t).toBeGreaterThan(0);
    });

    it("deletes a presentation, and deleting a missing one is harmless", async () => {
      await repo.create(pres("flow"));
      await repo.delete("FLOW");
      expect(await repo.exists("flow")).toBe(false);
      expect(await repo.list()).toEqual([]);
      expect(await code(repo.get("flow"))).toBe("not-found");
      await repo.delete("flow");
    });

    it("keeps SVG presentations: source text, kind, and group count", async () => {
      await repo.create(svgPres("diagram"));
      const { presentation } = await repo.get("diagram");
      expect(presentation).toEqual(svgPres("diagram"));
      expect(await repo.list()).toMatchObject([{ name: "diagram", source: "svg", status: "ok", groupCount: 1 }]);
    });

    it("lists Mermaid and SVG entries side by side, each with its kind", async () => {
      await repo.create(pres("flow"));
      await repo.create(svgPres("picture"));
      const kinds = Object.fromEntries((await repo.list()).map((e) => [e.name, e.source]));
      expect(kinds).toEqual({ flow: "mermaid", picture: "svg" });
    });

    it("refuses the name of an existing entry whatever its kind", async () => {
      await repo.create(pres("same"));
      expect(await code(repo.create(svgPres("same")))).toBe("name-taken");
    });

    it("saves and deletes an SVG presentation", async () => {
      const t = await repo.create(svgPres("diagram"));
      await repo.save(svgPres("diagram", SVG.replace("10 10", "20 20")), t);
      expect((await repo.get("diagram")).presentation.source).toContain("20 20");
      await repo.delete("diagram");
      expect(await repo.exists("diagram")).toBe(false);
    });

    it("allows reusing a name after delete", async () => {
      await repo.create(pres("flow"));
      await repo.delete("flow");
      await repo.create(pres("flow"));
      expect(await repo.exists("flow")).toBe(true);
    });
  });
}
