// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decideSuggestion, readKitState } from "../src/storage/kitStore";
import { readPath, writePath } from "../src/storage/skillsInstaller";
import { makeSuggestion, NewSuggestionSchema } from "../src/model/kit";
import { FakeDir } from "./storage/fakeDir";

const dec = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null);
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>';
const now = new Date("2026-12-18T12:00:00Z");
async function withSuggestions() {
  const root = new FakeDir();
  const icon = makeSuggestion(NewSuggestionSchema.parse({ type: "icon", name: "orb", svg: ICON, reason: "the launch step needs an orb" }), now);
  const tone = makeSuggestion(NewSuggestionSchema.parse({ type: "tone", name: "teal", color: "#14b8a6", reason: "a fourth accent colour" }), new Date(now.getTime() + 1000));
  await writePath(root, `diagram-kit/suggestions/${icon.id}.json`, JSON.stringify(icon));
  await writePath(root, `diagram-kit/suggestions/${tone.id}.json`, JSON.stringify(tone));
  return { root, icon, tone };
}

describe("the kit on disk", () => {
  it("a project with no diagram-kit folder has the default kit and nothing waiting", async () => {
    const s = await readKitState(new FakeDir());
    expect(s.suggestions).toEqual([]);
    expect(s.problems).toEqual([]);
    expect(Object.keys(s.loaded.icons)).toContain("globe");
    expect(s.own).toEqual({ icons: [], tones: [], edges: [] });
  });

  it("lists suggestions oldest first and reports files it cannot read, and icons that are not plain shapes", async () => {
    const { root } = await withSuggestions();
    await writePath(root, "diagram-kit/suggestions/broken.json", "{nope");
    await writePath(root, "diagram-kit/icons/evil.svg", '<svg viewBox="0 0 24 24"><script>x</script></svg>');
    const s = await readKitState(root);
    expect(s.suggestions.map((x) => x.id)).toEqual(["icon-orb", "tone-teal"]);
    expect(s.problems.join(" ")).toMatch(/broken\.json/);
    expect(s.problems.join(" ")).toMatch(/evil\.svg/);
    expect(s.loaded.icons.evil).toBeUndefined();
  });

  it("accepting writes the icon or the kit.json patch, and records the decision", async () => {
    const { root, icon, tone } = await withSuggestions();
    await decideSuggestion(root, icon, "accepted", undefined, now);
    expect(dec(await readPath(root, "diagram-kit/icons/orb.svg"))).toContain('<circle cx="12" cy="12" r="5"/>');
    await decideSuggestion(root, tone, "accepted", "  good  ", now);
    expect(JSON.parse(dec(await readPath(root, "diagram-kit/kit.json"))!).tones).toEqual({ teal: "#14b8a6" });
    const s = await readKitState(root);
    expect(s.suggestions.map((x) => x.status)).toEqual(["accepted", "accepted"]);
    expect(s.suggestions[1].note).toBe("good");
    expect(s.loaded.icons.orb).toBeDefined();
    expect(s.loaded.kit.tones.teal).toBe("#14b8a6");
    expect(s.own).toEqual({ icons: ["orb"], tones: ["teal"], edges: [] });
  });

  it("declining writes nothing into the kit, keeps the note, and a decided suggestion cannot be decided again", async () => {
    const { root, icon } = await withSuggestions();
    await decideSuggestion(root, icon, "declined", "use the target icon", now);
    expect(await readPath(root, "diagram-kit/icons/orb.svg")).toBeNull();
    expect(await readPath(root, "diagram-kit/kit.json")).toBeNull();
    const s = await readKitState(root);
    expect(s.suggestions[0]).toMatchObject({ status: "declined", note: "use the target icon" });
    await expect(decideSuggestion(root, s.suggestions[0], "accepted", undefined, now)).rejects.toThrow(/already declined/);
  });

  it("does not accept over a kit.json it cannot read", async () => {
    const { root, tone } = await withSuggestions();
    await writePath(root, "diagram-kit/kit.json", "{broken");
    await expect(decideSuggestion(root, tone, "accepted", undefined, now)).rejects.toThrow(/not valid JSON/);
    expect((await readKitState(root)).suggestions.find((x) => x.id === "tone-teal")!.status).toBe("pending");
  });
});
