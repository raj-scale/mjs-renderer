// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The command line the AI skills use. It runs for real (a child process, the repository's own copy), against a temporary copy of the sample project.
const root = process.cwd();
const dp = path.join(root, "skills/tools/dp.mjs");
let project = "";
let section = "";
let pres = "";

function run(...args: string[]): { code: number; out: string } {
  try {
    return { code: 0, out: execFileSync("node", [dp, ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string };
    return { code: err.status, out: `${err.stdout}${err.stderr}` };
  }
}
const json = (file: string) => JSON.parse(fs.readFileSync(path.join(pres, file), "utf8"));

beforeAll(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), "dp-test-"));
  fs.cpSync(path.join(root, "samples/project"), project, { recursive: true });
  section = run("new-section", project, "Tests").out.trim();
  pres = run("new-presentation", section, "Deck").out.trim();
}, 60_000);
afterAll(() => fs.rmSync(project, { recursive: true, force: true }));

describe("dp", () => {
  it("draws a diagram slide from a spec and the kit, and the project's own icon is usable", () => {
    expect(run("kit", project).out).toContain("Icons:");
    fs.mkdirSync(path.join(project, "diagram-kit/icons"), { recursive: true });
    fs.writeFileSync(path.join(project, "diagram-kit/icons/rocket.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2c3 3 4 7 4 11l-4 3-4-3c0-4 1-8 4-11z"/></svg>');
    const spec = path.join(project, "spec.json");
    fs.writeFileSync(spec, JSON.stringify({ title: "Launch", nodes: [{ id: "A", title: "Plan", icon: "rocket", col: 0 }, { id: "B", title: "Ship", icon: "flag", col: 1 }], edges: [{ from: "A", to: "B" }], steps: [{ name: "Plan", nodes: ["A"] }, { name: "Ship", nodes: ["B"] }] }));
    const r = run("new-diagram-slide", pres, "launch", "--project", project, "--spec", spec);
    expect(r.out).toContain("created");
    expect(fs.readFileSync(path.join(pres, "launch.svg"), "utf8")).toContain('id="n-A"');
    const meta = json("launch.json");
    expect(meta.source).toBe("svg");
    expect(meta.groups.map((g: { elements: string[] }) => g.elements)).toEqual([["g:n-A"], ["g:n-B", "g:e-A-B"]]);
    expect(run("validate", pres).code).toBe(0);
    const unknown = run("new-diagram-slide", pres, "bad", "--project", project, "--spec", spec.replace("spec", "nope"));
    expect(unknown.code).not.toBe(0);
    fs.writeFileSync(spec, JSON.stringify({ title: "x", nodes: [{ id: "A", title: "t", icon: "nope", col: 0 }], steps: [{ name: "s", nodes: ["A"] }] }));
    expect(run("new-diagram-slide", pres, "bad2", "--project", project, "--spec", spec).out).toContain('no icon "nope"');
    run("delete-slide", pres, "launch");
  });

  it("builds an animated scene slide from a spec, with a library image", () => {
    const spec = path.join(project, "scene.json");
    fs.writeFileSync(spec, JSON.stringify({
      title: "Cloud", layers: [
        { id: "logo", kind: "image", asset: "images/tech-logos/aws-logo-small.png", x: 200, y: 300, w: 200, h: 200 },
        { id: "note", kind: "text", text: "Hosted", x: 500, y: 380, fontSize: 48 },
      ],
      beats: [{ name: "Logo", narration: "Here", moves: [{ do: "enter", layer: "logo", how: "pop" }] }, { name: "Note", moves: [{ do: "enter", layer: "note", how: "type" }, { do: "move", layer: "logo", dx: -100 }] }],
    }));
    const r = run("new-scene-slide", pres, "scene", "--project", project, "--spec", spec);
    expect(r.out).toContain("created");
    expect(fs.existsSync(path.join(pres, "scene.assets/aws-logo-small.png"))).toBe(true);
    const meta = json("scene.json");
    expect(meta.groups.map((g: { props: string[] }) => g.props)).toEqual([["logo"], ["note"]]);
    expect(meta.groups[1].effects[0].type).toBe("move");
    expect(meta.template).toEqual({ name: "scene-dark" });
    expect(meta.props.find((p: { id: string }) => p.id === "title")).toMatchObject({ text: "Cloud", pin: { corner: "tl" } });
    expect(meta.groups.flatMap((g: { props: string[] }) => g.props)).not.toContain("title");
    expect(run("validate", pres).code).toBe(0);
    fs.writeFileSync(spec, JSON.stringify({ layers: [{ id: "a", kind: "text", text: "x", x: 0, y: 0 }], beats: [{ name: "b", moves: [{ do: "enter", layer: "zzz" }] }] }));
    const bad = run("new-scene-slide", pres, "scene2", "--project", project, "--spec", spec);
    expect(bad.code).not.toBe(0);
    expect(bad.out).toContain('"zzz", which does not exist');
    run("delete-slide", pres, "scene");
  });

  it("adds, lists and removes any effect on a slide of any kind, and refuses a wrong pairing", () => {
    const spec = path.join(project, "fx.json");
    fs.writeFileSync(spec, JSON.stringify({ title: "Fx", layers: [{ id: "n", kind: "text", text: "0", x: 0, y: 0 }, { id: "box", kind: "shape", x: 0, y: 100, w: 100, h: 50 }], beats: [{ name: "One", moves: [{ do: "enter", layer: "n" }, { do: "enter", layer: "box" }] }, { name: "Two", moves: [{ do: "highlight", layer: "box" }] }] }));
    expect(run("new-scene-slide", pres, "fx", "--project", project, "--spec", spec).code).toBe(0);
    expect(run("add-effect", pres, "fx", "--step", "@2", "--type", "dim", "--target", "box").out).toContain("added");
    expect(run("add-effect", pres, "fx", "--step", "Two", "--type", "count", "--target", "n", "--from", "0", "--to", "9", "--id", "c1").out).toContain("added c1");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "recolor", "--target", "box", "--color", "#ff0000", "--id", "r1").out).toContain("added r1");
    const types = json("fx.json").groups[1].effects.map((e: { type: string }) => e.type);
    expect(types).toEqual(expect.arrayContaining(["dim", "count", "recolor"]));
    expect(run("effects", pres, "fx").out).toContain("effect c1: count n");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "count", "--target", "box", "--from", "0", "--to", "1", "--id", "bad").out).toContain("Counting works on a text prop");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "wiggle", "--target", "box").out).toContain("is not an effect");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "show", "--target", "nope").out).toContain('prop "nope" does not exist');
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "rotate", "--target", "box", "--to", "90", "--px", "0", "--py", "1", "--id", "rot").out).toContain("added rot");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "fill", "--target", "box", "--to", "0.5", "--dir", "bottom", "--id", "fil").out).toContain("added fil");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "fill", "--target", "box", "--to", "3", "--id", "fil2").out).toContain("fraction from 0 to 1");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "strike", "--target", "n", "--id", "stk").out).toContain("added stk");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "rotate", "--target", "box", "--id", "bad2").out).toContain("needs an angle");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "encircle", "--target", "box", "--form", "box", "--id", "enc").out).toContain("added enc");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "stamp", "--target", "box", "--form", "ring", "--id", "stm").out).toContain("takes the form check or cross");
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "mark", "--target", "n", "--id", "mrk").out).toContain("added mrk");
    // several targets with a stagger, a curved move, a swap and a cover
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "pulse", "--target", "n,box", "--stagger", "0.5").out).toMatch(/pulse on box[^\n]*starts 0.5s in/);
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "move", "--target", "box", "--dx", "200", "--via", "100,-60", "--id", "arc").out).toContain("added arc");
    expect(json("fx.json").groups[1].effects.find((e: { id: string }) => e.id === "arc").via).toEqual([[100, -60]]);
    expect(run("add-effect", pres, "fx", "--step", "2", "--type", "move", "--target", "box", "--via", "1;2", "--id", "bad3").out).toContain("--via needs points");
    const withSpare = json("fx.json");
    withSpare.props.push({ id: "spare", kind: "shape", form: "rect", x: 900, y: 900, w: 50, h: 50, fill: "#ffffff" });
    fs.writeFileSync(path.join(pres, "fx.json"), JSON.stringify(withSpare));
    expect(run("swap", pres, "fx", "--step", "2", "--from", "box", "--to", "spare").out).toContain("swaps box for spare");
    const placed = json("fx.json").props;
    const boxAt = placed.find((p: { id: string }) => p.id === "box");
    expect(placed.find((p: { id: string }) => p.id === "spare")).toMatchObject({ x: boxAt.x + 25, y: boxAt.y }); // centred on the box it replaces
    expect(run("swap", pres, "fx", "--step", "2", "--from", "box", "--to", "spare").out).toContain("already has an effect");
    expect(run("cover", pres, "fx", "--step", "1", "--x", "0", "--y", "0", "--w", "300", "--h", "100").out).toContain("slides right away on the next click");
    const covered = json("fx.json");
    expect(covered.groups[0].props).toContain("cover-1");
    expect(covered.groups[0].effects.find((e: { target: string }) => e.target === "cover-1")).toMatchObject({ type: "move", trigger: "click", dx: 360 });
    expect(run("validate", pres).code).toBe(0);
    expect(run("remove-effect", pres, "fx", "--step", "2", "--id", "c1").code).toBe(0);
    expect(json("fx.json").groups[1].effects.map((e: { id: string }) => e.id)).not.toContain("c1");
    expect(run("validate", pres).code).toBe(0);
    run("delete-slide", pres, "fx");
  }, 60_000);

  it("adds a drawn picture to the library only when nothing close exists, and refuses unsafe ones", () => {
    const svg = path.join(project, "mark.svg");
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#e11"/></svg>');
    const tags = ["--tags", "unicorn,zzz-rare,icon", "--description", "A red dot"];
    expect(run("new-image", project, "red-dot", "--svg", svg, ...tags).out).toContain("added images/generated-icons/red-dot.svg");
    expect(fs.readFileSync(path.join(project, "images/generated-icons/images.yaml"), "utf8")).toContain("zzz-rare");
    expect(run("images", project, "zzz-rare").out).toContain("images/generated-icons/red-dot.svg");
    // a second picture with the same tags is refused with the first listed, unless a reason is given
    const again = run("new-image", project, "red-dot-2", "--svg", svg, ...tags);
    expect(again.code).not.toBe(0);
    expect(again.out).toContain("images/generated-icons/red-dot.svg");
    expect(run("new-image", project, "red-dot-2", "--svg", svg, ...tags, "--reason", "needs to be bigger").out).toContain("added");
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><script>alert(1)</script></svg>');
    expect(run("new-image", project, "bad", "--svg", svg, "--tags", "aa,bb", "--description", "x").out).toContain("script");
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg"><circle r="3"/></svg>');
    expect(run("new-image", project, "bad2", "--svg", svg, "--tags", "aa,bb", "--description", "x").out).toContain("viewBox");
  });

  it("files, accepts and declines kit suggestions, and an accepted icon becomes usable", () => {
    const svg = path.join(project, "bolt2.svg");
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>');
    expect(run("suggest", project, "--type", "icon", "--name", "bolt2", "--svg", svg, "--reason", "a second bolt for speed").out).toContain("filed icon-bolt2");
    expect(run("suggest", project, "--type", "icon", "--name", "bolt2", "--svg", svg, "--reason", "again please").out).toContain("already waiting");
    expect(run("suggestions", project, "--status", "pending").out).toContain("icon-bolt2");
    expect(run("kit", project).out).toContain("waiting for a person");
    expect(run("accept", project, "icon-bolt2").out).toContain("diagram-kit/icons/bolt2.svg");
    expect(run("kit", project).out).toContain("bolt2");
    expect(run("suggest", project, "--type", "tone", "--name", "teal", "--color", "#14b8a6", "--reason", "a fourth accent").code).toBe(0);
    expect(run("decline", project, "tone-teal", "--note", "enough tones").out).toContain("declined");
    const again = run("suggest", project, "--type", "tone", "--name", "teal", "--color", "#14b8a6", "--reason", "once more");
    expect(again.code).not.toBe(0);
    expect(again.out).toContain("enough tones");
    expect(run("accept", project, "tone-teal").code).not.toBe(0); // already decided
  });

  it("makes numbered folders", () => {
    expect(path.basename(section)).toMatch(/^\d\d-Tests$/);
    expect(path.basename(pres)).toBe("01-Deck");
    expect(json("presentation.json")).toEqual({ formatVersion: 1, slides: [] });
  });

  it("finds templates and images by words", () => {
    expect(run("templates", project, "timeline").out).toContain("timeline-infographic");
    expect(run("images", project, "gear").out).toContain("images/general-icons/gear-badge-dark.png");
  });

  it("makes a template slide with replaced text, narration and an added unit", () => {
    const r = run("new-slide", pres, "pillars", "--project", project, "--template", "key-highlights", "--extend", "card=1", "--text", "card4-head-c1=Fifth", "--notes", "@6=Say the fifth point.");
    expect(r.out).toContain("created");
    const meta = json("pillars.json");
    expect(meta.groups).toHaveLength(7);
    expect(meta.groups[5].notes).toBe("Say the fifth point.");
    expect(meta.props.find((p: { id: string }) => p.id === "card4-head-c1").text).toBe("Fifth");
    expect(meta.template.added).toEqual({ card: 1 });
    expect(json("presentation.json").slides).toEqual(["pillars"]);
  });

  it("swaps a template's picture for a library image, fitted to the element's box", () => {
    expect(run("new-slide", pres, "flow", "--project", project, "--template", "sequential-flow", "--image", "agent1=images/general-icons/gear-badge-dark.png").out).toContain("created");
    const meta = json("flow.json");
    const old = meta.props.find((p: { id: string }) => p.id === "agent2"); // a picture left as the template had it: 96 x 82
    const img = meta.props.find((p: { id: string }) => p.id === "agent1");
    expect(img.asset).toBe("gear-badge-dark.png");
    expect(img.w).toBeLessThanOrEqual(old.w);
    expect(img.h).toBeLessThanOrEqual(old.h);
    expect(fs.existsSync(path.join(pres, "flow.assets", "gear-badge-dark.png"))).toBe(true);
    expect(fs.existsSync(path.join(pres, "flow.assets", "robot.png"))).toBe(true); // the other agents still use it
  });

  it("makes a custom slide, fitting an image by one side", () => {
    const spec = path.join(project, "spec.json");
    fs.writeFileSync(spec, JSON.stringify({ props: [{ id: "t", kind: "text", text: "Hi", x: 64, y: 64, w: 600 }, { id: "i", kind: "image", asset: "images/general-icons/gear-badge-dark.png", alt: "Gear", x: 64, y: 200, w: 100 }], groups: [{ id: "a", name: "A", notes: "Say hi.", elements: [], props: ["t", "i"] }] }));
    expect(run("new-custom-slide", pres, "custom", "--project", project, "--spec", spec).code).toBe(0);
    const img = json("custom.json").props.find((p: { id: string }) => p.id === "i");
    expect(img.h).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(pres, "custom.assets", img.asset))).toBe(true);
  });

  it("validates its own work, and reports overflow", () => {
    expect(run("validate", pres).out).toContain("OK: no problems.");
    run("new-slide", pres, "long", "--project", project, "--template", "key-statement", "--text", `statement=${"A very long statement indeed. ".repeat(14)}`);
    const v = run("validate", pres);
    expect(v.code).toBe(1);
    expect(v.out).toContain('text "statement" probably runs past the bottom');
  });

  it("prints what it built", () => {
    expect(run("outline", pres).out).toContain("step @1 intro");
  });

  it("explains a mistake and writes nothing", () => {
    const before = fs.readdirSync(pres).sort();
    const bad = [
      run("new-slide", pres, "x1", "--project", project, "--template", "key-statement", "--text", "nosuch=hi"),
      run("new-slide", pres, "x2", "--project", project, "--template", "key-statement", "--extend", "card=1"),
      run("new-slide", pres, "x3", "--project", project, "--template", "key-statement", "--image", "quote=images/nope.png"),
      run("new-slide", pres, "x4", "--project", project, "--template", "nosuch"),
      run("new-slide", pres, "pillars", "--project", project, "--template", "key-statement"),
      run("new-slide", pres, "x5", "--project", project, "--template", "key-statement", "--notes", "@99=hi"),
    ];
    expect(bad.map((b) => b.code)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(bad[0]!.out).toContain('"nosuch" is not a text element');
    expect(bad[1]!.out).toContain('no extension "card"');
    expect(bad[2]!.out).toContain('No image "images/nope.png"');
    expect(bad[3]!.out).toContain('No template "nosuch"');
    expect(bad[4]!.out).toContain("already exists");
    expect(bad[5]!.out).toContain('no step "@99"');
    expect(fs.readdirSync(pres).sort()).toEqual(before);
  });

  it("gives a Mermaid slide the default title frame, replacing it when run again, and and the kit slides have no background", () => {
    const src = path.join(pres, "t.mmd");
    fs.writeFileSync(src, "flowchart LR\n  A([Start]) --> B([End])\n");
    const groups = path.join(pres, "t-groups.json");
    fs.writeFileSync(groups, JSON.stringify({ groups: [{ id: "g1", name: "All", notes: "", elements: ["n:A", "e:L_A_B_0", "n:B"] }] }));
    expect(run("new-mermaid-slide", pres, "titled", "--source", src, "--groups", groups, "--title", "A headline.").code).toBe(0);
    const t = json("titled.json").props[0];
    expect(t).toMatchObject({ id: "title", kind: "text", text: "A headline.", font: "serif", bold: true, color: "#1b2440" });
    expect(json("titled.json").groups[0].props).toBeUndefined(); // owned by no group: always visible
    expect(run("add-title", pres, "titled", "--title", "Another.").code).toBe(0);
    expect(json("titled.json").props.filter((p: { id: string }) => p.id === "title")).toHaveLength(1);
    expect(json("titled.json").props[0].text).toBe("Another.");
    expect(run("add-title", pres, "titled", "--title", "x", "--color", "red").out).toContain("color");
    const kitDir = path.join(root, "samples/project/03-Mermaid-rendering/02-Diagram-kit");
    expect(fs.readFileSync(path.join(kitDir, "02-rag-kit.svg"), "utf8")).not.toMatch(/id="background"|radialGradient/); // the kit slides draw no background
  });

  it("removes a slide and its files", () => {
    expect(run("delete-slide", pres, "long").code).toBe(0);
    expect(fs.existsSync(path.join(pres, "long.json"))).toBe(false);
    expect(json("presentation.json").slides).not.toContain("long");
  });

  it("finds nothing wrong with the shipped sample project", () => {
    expect(run("validate", path.join(root, "samples/project")).out).toContain("OK: no problems.");
    expect(run("check-templates", path.join(root, "samples/project")).code).toBe(0);
  });

  it("previews a slide as images and the lint finds a planted overlap", () => {
    const spec = path.join(project, "overlap.json");
    fs.writeFileSync(spec, JSON.stringify({ title: "Planted", nodes: [{ id: "A", title: "Plan", icon: "flag", col: 0, row: 0 }, { id: "B", title: "Ship", icon: "bolt", col: 0, row: 0.4 }, { id: "C", title: "Done", icon: "target", col: 1 }], edges: [{ from: "A", to: "C" }], steps: [{ name: "All", notes: "n", nodes: ["A", "B", "C"] }] }));
    expect(run("new-diagram-slide", pres, "overlap", "--project", project, "--spec", spec).code).toBe(0);
    const out = path.join(project, "shots");
    const r = run("preview", pres, "overlap", "--out", out);
    expect(r.code).toBe(1);
    expect(r.out).toContain("overlap: g:n-A and g:n-B");
    const png = fs.readFileSync(path.join(out, "overlap-step-1.png"));
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
    const clean = path.join(project, "clean.json");
    fs.writeFileSync(clean, JSON.stringify({ title: "Clean", nodes: [{ id: "A", title: "Plan", icon: "flag", col: 0 }, { id: "B", title: "Ship", icon: "bolt", col: 1 }], edges: [{ from: "A", to: "B" }], steps: [{ name: "Plan", notes: "n", nodes: ["A"] }, { name: "Ship", notes: "n", nodes: ["B"] }] }));
    expect(run("new-diagram-slide", pres, "clean", "--project", project, "--spec", clean).code).toBe(0);
    const ok = run("lint", pres, "clean");
    expect(ok.out).toContain("Lint: nothing overlaps");
    expect(ok.code).toBe(0);
    expect(run("lint", pres, "nope").code).not.toBe(0);
  }, 180_000);

  it("sets a morph transition and notes a morph slide that shares nothing", () => {
    expect(run("set-transition", pres, "clean", "--effect", "morph", "--seconds", "1.5").code).toBe(0);
    expect(json("clean.json").transition).toEqual({ effect: "morph", seconds: 1.5 });
    expect(run("set-transition", pres, "clean", "--effect", "none").code).toBe(0);
    const first = json("presentation.json").slides[0];
    expect(run("set-transition", pres, first, "--effect", "morph").code).toBe(0);
    expect(run("validate", pres).out).toMatch(/morph/i);
    expect(run("set-transition", pres, first, "--effect", "none").code).toBe(0);
    expect(json("clean.json").transition).toBeUndefined();
  });

  it("validate notes narration that instructs the instructor", () => {
    expect(run("set-footnote", pres, "clean", "--footnote", "@1=").code).toBe(0);
    const f = path.join(pres, "clean.json");
    const m = JSON.parse(fs.readFileSync(f, "utf8"));
    m.groups[0].notes = "Pause here. Ask the learners what they think.";
    fs.writeFileSync(f, JSON.stringify(m));
    expect(run("validate", pres).out).toMatch(/instructions to the instructor/);
    m.groups[0].notes = "So what do you think happens next?";
    fs.writeFileSync(f, JSON.stringify(m));
    expect(run("validate", pres).out).not.toMatch(/instructions to the instructor/);
  }, 60_000);

  it("a story file and its presentation folder share one name", () => {
    const made = run("new-story", section, "Acme Home: Set the stage");
    expect(made.code).toBe(0);
    const file = made.out.split("\n")[0]!.trim();
    expect(path.basename(file)).toMatch(/^\d\d-Acme-Home-Set-the-stage\.story\.md$/);
    const text = fs.readFileSync(file, "utf8");
    const name = path.basename(file).replace(/\.story\.md$/, "");
    expect(text).toContain(`# Name\n${name}`);
    expect(run("validate", section).out).toMatch(/has no presentation folder/);
    const folder = run("new-presentation", section, "--story", file).out.trim();
    expect(path.basename(folder)).toBe(name);
    expect(run("validate", section).out).not.toMatch(/has no presentation folder/);
    expect(run("new-presentation", section, "--story", file).code).toBe(1);
    fs.writeFileSync(file, text.replace(`# Name\n${name}`, "# Name\n05-other"));
    expect(run("validate", section).out).toMatch(/They must match/);
  }, 60_000);

  it("every presentation starts with a title slide", () => {
    const note = /is not a title slide/;
    expect(run("validate", pres).out).toMatch(note);
    expect(run("title-init", project).code).toBe(0);
    expect(fs.existsSync(path.join(project, "templates", "title-slide-dark", "template.yaml"))).toBe(true);
    expect(run("title-init", project).out).toMatch(/already exists/);
    expect(run("new-slide", pres, "00-title", "--template", "title-slide-dark", "--project", project, "--text", "title=Hello", "--text", "learn-1=1. Do a thing").code).toBe(0);
    const idx = path.join(pres, "presentation.json");
    const index = JSON.parse(fs.readFileSync(idx, "utf8"));
    index.slides = ["00-title", ...index.slides.filter((x: string) => x !== "00-title")];
    fs.writeFileSync(idx, JSON.stringify(index));
    expect(run("validate", pres).out).not.toMatch(note);
  }, 60_000);

  it("builds a walkthrough slide that is marked as one, and suggests walkthroughs for the instructor to accept", () => {
    expect(run("walkthrough-init", project).code).toBe(0);
    expect(run("walkthrough-init", project).out).toMatch(/already exists/);
    const made = run("new-slide", pres, "wt", "--template", "walkthrough-slide-dark", "--project", project, "--text", "title=Inspect a chat", "--text", "objective-3=", "--text", "ref-4=");
    expect(made.code).toBe(0);
    const meta = json("wt.json");
    expect(meta.walkthrough).toBe(true);
    const ids = (meta.props as { id: string }[]).map((p) => p.id);
    expect(ids).toContain("objective-2");
    expect(ids).not.toContain("objective-3");
    expect(ids).not.toContain("ref-4");
    expect(meta.groups.flatMap((g: { props?: string[] }) => g.props ?? [])).not.toContain("objective-3");
    expect(json("clean.json").walkthrough).toBeUndefined();

    const story = path.join(section, "99-w.story.md");
    fs.writeFileSync(story, "# Title\nW\n\n# Prefix\n99\n\n# Name\n99-w\n\n# Episode\nE\n\n## Scene 1: One\nWhy\n");
    expect(run("suggest-walkthrough", story, "--scene", "1", "--title", "The notebook", "--description", "Show the data.", "--objective", "Run it", "--reference", "Notebook 01").code).toBe(0);
    expect(run("suggest-walkthrough", story, "--scene", "1", "--title", "the notebook", "--description", "x").code).toBe(1);
    expect(run("suggest-walkthrough", story, "--scene", "5", "--title", "T", "--description", "x").code).toBe(1);
    const text = fs.readFileSync(story, "utf8");
    expect(text).toContain("#### Walkthrough 1.1: The notebook");
    expect(text).toContain("**Suggested**");
    expect(run("validate", section).out).toMatch(/1 walkthrough\(s\) suggested by the AI/);
    fs.writeFileSync(story, text.replace("**Suggested**\n", ""));
    expect(run("validate", section).out).not.toMatch(/suggested by the AI/);
  }, 60_000);

  it("sets and removes a step's footnote", () => {
    expect(run("set-footnote", pres, "clean", "--footnote", "@1=One line for step one").code).toBe(0);
    expect(json("clean.json").groups[0].footnote).toBe("One line for step one");
    expect(run("set-footnote", pres, "clean", "--footnote", "@1=").code).toBe(0);
    expect(json("clean.json").groups[0].footnote).toBeUndefined();
    expect(run("set-footnote", pres, "clean", "--footnote", "@9=x").code).toBe(1);
  });

  it("draws and checks slides against a colour palette", () => {
    const spec = path.join(project, "pal.json");
    fs.writeFileSync(spec, JSON.stringify({ title: "Palette", nodes: [{ id: "A", title: "New", icon: "bolt", role: "new", col: 0 }, { id: "B", title: "API", icon: "database", role: "service", col: 1 }], edges: [{ from: "A", to: "B" }], steps: [{ name: "All", notes: "n", nodes: ["A", "B"] }] }));
    expect(run("new-diagram-slide", pres, "pal-night", "--project", project, "--spec", spec).code).toBe(0);
    expect(fs.readFileSync(path.join(pres, "pal-night.svg"), "utf8")).toContain("#E8A33D");
    expect(run("new-diagram-slide", pres, "pal-day", "--project", project, "--spec", spec, "--palette", "daylight").code).toBe(0);
    expect(fs.readFileSync(path.join(pres, "pal-day.svg"), "utf8")).toContain("#D97706");
    expect(json("pal-day.json").palette).toBe("daylight");
    expect(run("new-diagram-slide", pres, "pal-bad", "--project", project, "--spec", spec, "--palette", "nope").code).toBe(1);
    const custom = path.join(project, "tok.json");
    fs.writeFileSync(custom, JSON.stringify({ props: [{ id: "t", kind: "text", text: "Hello", x: 64, y: 64, fontSize: 40, color: "$tone.indigo", w: 600 }, { id: "c", kind: "shape", form: "rect", x: 64, y: 200, w: 200, h: 100, fill: "$surface.card", stroke: "#123456" }], groups: [{ id: "s", name: "One", notes: "n", elements: [], props: ["t", "c"] }] }));
    expect(run("new-custom-slide", pres, "tok", "--project", project, "--spec", custom, "--palette", "night").code).toBe(0);
    const m = json("tok.json");
    expect(m.props[0].color).toBe("#7C8CFF");
    expect(m.palette).toBe("night");
    expect(fs.readFileSync(path.join(pres, "tok.svg"), "utf8")).toContain("#0A0F1F"); // the page takes the palette's background
    expect(run("validate", pres).out).toMatch(/tok: 1 colour\(s\) are outside the "night" palette: #123456/);
    const list = run("palettes", project);
    expect(list.out).toContain("$tone.amber");
    expect(list.out).toContain("daylight");
  });
});
