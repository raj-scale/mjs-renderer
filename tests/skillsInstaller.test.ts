// @vitest-environment node
import { describe, expect, it } from "vitest";
import { inspectInstall, readPath, runInstall, sha256Hex, writePath } from "../src/storage/skillsInstaller";
import { RECORD_PATH, AGENTS_START, type SkillsManifest } from "../src/model/skillsInstall";
import { FakeDir } from "./storage/fakeDir";

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null);
const A = ".claude/skills/a/SKILL.md";
const DP = ".claude/tools/dp.mjs";

async function shipped(files: Record<string, string>, version: string) {
  const manifest: SkillsManifest = { version, skills: ["a"], agents: "Use the skills.", files: await Promise.all(Object.entries(files).map(async ([path, text]) => ({ path, sha256: await sha256Hex(enc(text)), size: text.length }))) };
  const fetcher = (async (url: string) => {
    const path = decodeURIComponent(String(url)).split("ai-skills/")[1]!;
    return files[path] === undefined ? new Response("no", { status: 404 }) : new Response(enc(files[path]!));
  }) as unknown as typeof fetch;
  return { manifest, fetcher };
}

describe("installing the skills", () => {
  it("writes the files, the record and an AGENTS.md block, and is then current", async () => {
    const root = new FakeDir();
    const v1 = await shipped({ [A]: "skill one", [DP]: "tool one" }, "v1");
    const state = await inspectInstall(root, v1.manifest);
    expect(state.plan.status).toBe("none");
    const result = await runInstall(root, state, {}, v1.fetcher);
    expect(result.written).toEqual([A, DP]);
    expect(dec(await readPath(root, A))).toBe("skill one");
    expect(dec(await readPath(root, "AGENTS.md"))).toContain(AGENTS_START);
    expect(JSON.parse(dec(await readPath(root, RECORD_PATH))!).version).toBe("v1");
    expect((await inspectInstall(root, v1.manifest)).plan.status).toBe("current");
  });

  it("updates old files, keeps the user's edits and their own skills, and can overwrite edits when asked", async () => {
    const root = new FakeDir();
    const v1 = await shipped({ [A]: "skill one", [DP]: "tool one" }, "v1");
    await runInstall(root, await inspectInstall(root, v1.manifest), {}, v1.fetcher);
    await writePath(root, A, "my edited skill");
    await writePath(root, ".claude/skills/mine/SKILL.md", "my own skill");

    const v2 = await shipped({ [A]: "skill two", [DP]: "tool two" }, "v2");
    const state = await inspectInstall(root, v2.manifest);
    expect(state.plan.status).toBe("outdated");
    const result = await runInstall(root, state, {}, v2.fetcher);
    expect(result.written).toEqual([DP]);
    expect(result.kept).toEqual([{ path: A, why: "edited" }]);
    expect(dec(await readPath(root, A))).toBe("my edited skill");
    expect(dec(await readPath(root, DP))).toBe("tool two");
    expect(dec(await readPath(root, ".claude/skills/mine/SKILL.md"))).toBe("my own skill");

    const forced = await runInstall(root, await inspectInstall(root, v2.manifest), { overwriteEdited: true }, v2.fetcher);
    expect(forced.written).toEqual([A]);
    expect(dec(await readPath(root, A))).toBe("skill two");
  });

  it("does not replace a file at one of its paths that it did not write", async () => {
    const root = new FakeDir();
    await writePath(root, A, "somebody else's skill");
    const v1 = await shipped({ [A]: "skill one", [DP]: "tool one" }, "v1");
    const result = await runInstall(root, await inspectInstall(root, v1.manifest), { overwriteEdited: true }, v1.fetcher);
    expect(result.written).toEqual([DP]);
    expect(result.kept).toEqual([{ path: A, why: "foreign" }]);
    expect(dec(await readPath(root, A))).toBe("somebody else's skill");
  });

  it("writes nothing when a download fails or does not match", async () => {
    const root = new FakeDir();
    const v1 = await shipped({ [A]: "skill one", [DP]: "tool one" }, "v1");
    const broken = (async (url: string) => (String(url).endsWith("dp.mjs") ? new Response(enc("tampered")) : new Response(enc("skill one")))) as unknown as typeof fetch;
    await expect(runInstall(root, await inspectInstall(root, v1.manifest), {}, broken)).rejects.toThrow(/did not download correctly/);
    expect(await readPath(root, A)).toBeNull();
    expect(await readPath(root, RECORD_PATH)).toBeNull();
  });
});
