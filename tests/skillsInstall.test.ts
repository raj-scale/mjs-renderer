import { describe, expect, it } from "vitest";
import { AGENTS_END, AGENTS_START, nextRecord, parseRecord, planInstall, withAgentsBlock, type SkillsManifest } from "../src/model/skillsInstall";

const manifest: SkillsManifest = {
  version: "v2",
  skills: ["a"],
  files: [
    { path: ".claude/skills/a/SKILL.md", sha256: "new-a", size: 1 },
    { path: ".claude/tools/dp.mjs", sha256: "new-dp", size: 1 },
  ],
  agents: "Use the skills.",
};
const A = ".claude/skills/a/SKILL.md";
const DP = ".claude/tools/dp.mjs";

describe("planInstall", () => {
  it("is a fresh install when nothing is there", () => {
    const p = planInstall(manifest, { [A]: null, [DP]: null }, null);
    expect(p.status).toBe("none");
    expect(p.items.map((i) => i.state)).toEqual(["new", "new"]);
    expect(p.writable).toEqual([A, DP]);
  });

  it("is current when the files are the shipped ones", () => {
    const p = planInstall(manifest, { [A]: "new-a", [DP]: "new-dp" }, { version: "v2", files: { [A]: "new-a", [DP]: "new-dp" } });
    expect(p.status).toBe("current");
    expect(p.writable).toEqual([]);
  });

  it("updates a file that is exactly as the last install wrote it", () => {
    const p = planInstall(manifest, { [A]: "old-a", [DP]: "new-dp" }, { version: "v1", files: { [A]: "old-a", [DP]: "old-dp" } });
    expect(p.status).toBe("outdated");
    expect(p.items.find((i) => i.path === A)?.state).toBe("update");
    expect(p.writable).toEqual([A]);
    expect(p.installedVersion).toBe("v1");
  });

  it("keeps a file the user changed unless asked to overwrite it", () => {
    const p = planInstall(manifest, { [A]: "my-edit", [DP]: "new-dp" }, { version: "v1", files: { [A]: "old-a", [DP]: "old-dp" } });
    expect(p.items.find((i) => i.path === A)?.state).toBe("edited");
    expect(p.writable).toEqual([]);
    expect(p.writableWithEdits).toEqual([A]);
  });

  it("never touches a file at one of our paths that the user made themselves", () => {
    const p = planInstall(manifest, { [A]: "their-own-skill", [DP]: null }, null);
    expect(p.items.find((i) => i.path === A)?.state).toBe("foreign");
    expect(p.writable).toEqual([DP]);
    expect(p.writableWithEdits).toEqual([DP]);
  });
});

describe("nextRecord", () => {
  it("records what was written and keeps earlier entries for files that were skipped", () => {
    const prev = { version: "v1", files: { [A]: "old-a", [DP]: "old-dp" } };
    const r = nextRecord(manifest, [DP], prev);
    expect(r).toEqual({ version: "v2", files: { [A]: "old-a", [DP]: "new-dp" } });
  });
});

describe("parseRecord", () => {
  it("reads a record and ignores anything else", () => {
    expect(parseRecord('{"version":"v1","files":{"a":"x"}}')).toEqual({ version: "v1", files: { a: "x" } });
    expect(parseRecord("not json")).toBeNull();
    expect(parseRecord('{"version":1}')).toBeNull();
    expect(parseRecord(null)).toBeNull();
  });
});

describe("withAgentsBlock", () => {
  it("makes the file when there is none", () => {
    const t = withAgentsBlock(null, "Use the skills.");
    expect(t).toContain(AGENTS_START);
    expect(t).toContain("Use the skills.");
  });

  it("appends to an existing file and leaves its own text alone", () => {
    const t = withAgentsBlock("# Mine\n\nBe brief.\n", "Use the skills.");
    expect(t.startsWith("# Mine\n\nBe brief.\n")).toBe(true);
    expect(t.endsWith(`${AGENTS_END}\n`)).toBe(true);
  });

  it("replaces its own block on a second install, once", () => {
    const once = withAgentsBlock("# Mine\n", "First.");
    const twice = withAgentsBlock(once, "Second.");
    expect(twice).toContain("Second.");
    expect(twice).not.toContain("First.");
    expect(twice.split(AGENTS_START).length).toBe(2);
    expect(withAgentsBlock(twice, "Second.")).toBe(twice);
  });
});
