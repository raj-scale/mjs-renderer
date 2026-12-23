// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The skills tell an AI which commands and options to run. If they name one that `dp.mjs` does not have, the AI fails at the first step.
const root = process.cwd();
const dp = fs.readFileSync(path.join(root, "skills/tools/dp.mjs"), "utf8");
const commands = new Set([...dp.matchAll(/^ {2}async (?:"([a-z-]+)"|([a-z]+))\(\)/gm)].map((m) => m[1] ?? m[2]!));
const skillDirs = fs.readdirSync(path.join(root, "skills"), { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(root, "skills", e.name, "SKILL.md"))).map((e) => e.name);
const text = (name: string) => fs.readFileSync(path.join(root, "skills", name, "SKILL.md"), "utf8");

describe("the skills and the dp command line agree", () => {
  it("has commands and skills to check", () => {
    expect(commands.size).toBeGreaterThan(10);
    expect(skillDirs.length).toBeGreaterThanOrEqual(7);
  });

  it.each(skillDirs)("%s names only commands dp has", (name) => {
    const used = [...text(name).matchAll(/(?:\bdp|dp\.mjs) ([a-z][a-z-]+)/g)].map((m) => m[1]!);
    const unknown = used.filter((c) => !commands.has(c) && !["means", "command", "below", "mjs"].includes(c));
    expect(unknown).toEqual([]);
  });

  it.each(skillDirs)("%s names only options dp reads", (name) => {
    const flags = [...text(name).matchAll(/ --([a-z][a-z-]+)/g)].map((m) => m[1]!);
    // `--project` and the others are read through `opt.<name>` or `opt["<name>"]`; the dp header documents the rest
    const known = (f: string) => dp.includes(`opt.${f}`) || dp.includes(`opt["${f}"]`) || dp.includes(`--${f} `);
    const foreign = new Set(["save-dev", "port", "chromium"]); // npm and npx flags that are not dp's
    expect(flags.filter((f) => !known(f) && !foreign.has(f))).toEqual([]);
  });

  it("every dp command is described to the AI in build-presentation", () => {
    const table = text("build-presentation");
    const missing = [...commands].filter((c) => !table.includes(`dp ${c}`));
    expect(missing).toEqual([]);
  });
});
