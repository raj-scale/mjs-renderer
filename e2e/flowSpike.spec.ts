import { expect, test } from "@playwright/test";
import fs from "node:fs";

// Phase 43.3 spike, kept as a guard for 43.4: (1) plain CSS 3D reproduces the model's projection in a real browser, so the flow scene
// needs no Three.js; (2) the same page rendered twice and inlined twice does not collide on ids, for both kinds of source.
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/#/library");
});

test("CSS 3D places every plane where the model says, flat and exactly window-sized at rest", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const m = await import(/* @vite-ignore */ "/src/model/flowMap.ts");
    const W = innerWidth, H = innerHeight;
    const l = m.flowLayout(6, { aspect: W / H });
    document.body.innerHTML = "";
    const root = document.createElement("div");
    root.style.cssText = `position:fixed;inset:0;overflow:hidden;perspective:${m.cssPerspective(l.fov, H)}px;background:#ddd`;
    const scene = document.createElement("div");
    scene.style.cssText = "position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d";
    root.append(scene);
    const els = l.planes.map((p: { x: number; y: number; z: number }) => {
      const d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${-W / 2}px;top:${-H / 2}px;width:${W}px;height:${H}px;background:#9cf;border:1px solid #036;box-sizing:border-box;transform:${m.cssPlaneTransform(p, H)}`;
      scene.append(d);
      return d;
    });
    document.body.append(root);
    const rects = (cam: { x: number; y: number; z: number }) => {
      scene.style.transform = m.cssSceneTransform(cam, l.fov, H);
      return els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    };
    const predict = (cam: { x: number; y: number; z: number }) => l.planes.map((p: { x: number; y: number; z: number }) => {
      const a = m.ndc({ x: p.x - l.plane.w / 2, y: p.y + l.plane.h / 2, z: p.z }, cam, l.fov, l.aspect);
      const b = m.ndc({ x: p.x + l.plane.w / 2, y: p.y - l.plane.h / 2, z: p.z }, cam, l.fov, l.aspect);
      return { x: ((a.x + 1) / 2) * W, y: ((1 - a.y) / 2) * H, w: ((b.x - a.x) / 2) * W, h: ((a.y - b.y) / 2) * H };
    });
    const poses = { rest: l.rest[2], overview: l.overview, mid: m.cameraBetween(l.rest[0], l.rest[4], 0.45) };
    return Object.fromEntries(Object.entries(poses).map(([k, cam]) => [k, { got: rects(cam as never), want: predict(cam as never) }]));
  });
  // at rest the third plane is the window itself, to the pixel (so text is as crisp as on the flat page)
  for (const [f, v] of Object.entries({ x: 0, y: 0, w: 1200, h: 800 })) expect(r.rest.got[2][f], `rest plane 2 ${f}`).toBeCloseTo(v, 6);
  // and every plane, in every pose, is where `ndc` says it is
  for (const k of Object.keys(r)) r[k].got.forEach((g: Record<string, number>, i: number) => {
    for (const f of ["x", "y", "w", "h"]) expect(g[f], `${k} plane ${i} ${f}`).toBeCloseTo(r[k].want[i][f], 0);
  });
  // the overview holds all six planes inside the window
  for (const g of r.overview.got) {
    expect(g.x).toBeGreaterThanOrEqual(-0.5);
    expect(g.y).toBeGreaterThanOrEqual(-0.5);
    expect(g.x + g.w).toBeLessThanOrEqual(1200.5);
    expect(g.y + g.h).toBeLessThanOrEqual(800.5);
  }
});

const SVG = fs.readFileSync("samples/svg/layered-architecture.svg", "utf8");
const MERMAID = "flowchart LR\n  A([Start]) --> B{Check}\n  B --> C[Done]";

for (const [kind, source] of [["mermaid", MERMAID], ["svg", SVG]] as const) {
  test(`the same ${kind} page rendered twice and inlined twice has unique ids that each point into their own copy`, async ({ page }) => {
    const r = await page.evaluate(async ([k, src]) => {
      const { renderDiagram } = await import(/* @vite-ignore */ "/src/diagram/render.ts");
      const [a, b] = await Promise.all([renderDiagram(src, "written", k as "mermaid" | "svg"), renderDiagram(src, "written", k as "mermaid" | "svg")]);
      document.body.innerHTML = '<div id="c1" style="width:600px"></div><div id="c2" style="width:600px"></div>';
      document.getElementById("c1")!.innerHTML = a.svg;
      document.getElementById("c2")!.innerHTML = b.svg;
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id).filter((i) => i !== "c1" && i !== "c2");
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      const refs = (root: Element) => {
        const out: string[] = [];
        for (const e of root.querySelectorAll("*")) for (const at of e.getAttributeNames()) {
          const v = e.getAttribute(at) ?? "";
          for (const m of v.matchAll(/url\(\s*['"]?#([^)'"\s]+)/g)) out.push(m[1]);
          if ((at === "href" || at === "xlink:href") && v.startsWith("#")) out.push(v.slice(1));
        }
        return out;
      };
      const stray = ["c1", "c2"].flatMap((c) => { const root = document.getElementById(c)!; return refs(root).filter((id) => !root.querySelector(`[id="${CSS.escape(id)}"]`)); });
      const size = (c: string) => { const s = document.getElementById(c)!.querySelector("svg")!.getBoundingClientRect(); return [Math.round(s.width), Math.round(s.height)]; };
      return { n: ids.length, dup, stray, s1: size("c1"), s2: size("c2"), same: a.svg === b.svg };
    }, [kind, source] as const);
    expect(r.n).toBeGreaterThan(0);
    expect(r.dup).toEqual([]);
    expect(r.stray).toEqual([]); // every url(#id) and href="#id" resolves inside its own copy
    expect(r.s1).toEqual(r.s2); // the scoped styles apply to both, so the two copies lay out the same
    expect(r.s1[0]).toBeGreaterThan(0);
  });
}

test("at rest only the active plane takes the mouse, and clicks land on the right element inside it", async ({ page }) => {
  const r = await page.evaluate(async () => {
    const m = await import(/* @vite-ignore */ "/src/model/flowMap.ts");
    const W = innerWidth, H = innerHeight;
    const l = m.flowLayout(4, { aspect: W / H });
    document.body.innerHTML = "";
    const root = document.createElement("div");
    root.style.cssText = `position:fixed;inset:0;overflow:hidden;perspective:${m.cssPerspective(l.fov, H)}px`;
    const scene = document.createElement("div");
    scene.style.cssText = `position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;transform:${m.cssSceneTransform(l.rest[1], l.fov, H)}`;
    root.append(scene);
    l.planes.forEach((p: { x: number; y: number; z: number }, i: number) => {
      const d = document.createElement("div");
      d.dataset.plane = String(i);
      d.style.cssText = `position:absolute;left:${-W / 2}px;top:${-H / 2}px;width:${W}px;height:${H}px;transform:${m.cssPlaneTransform(p, H)};pointer-events:${i === 1 ? "auto" : "none"}`;
      d.innerHTML = `<button data-btn="${i}" style="position:absolute;left:300px;top:200px;width:120px;height:40px">b${i}</button>`;
      scene.append(d);
    });
    document.body.append(root);
    (window as unknown as { clicks: string[] }).clicks = [];
    document.addEventListener("click", (e) => (window as unknown as { clicks: string[] }).clicks.push((e.target as HTMLElement).dataset.btn ?? "?"));
    const b = document.querySelector('[data-btn="1"]')!.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, bx: b.x, by: b.y, atCentre: (document.elementFromPoint(b.x + 5, b.y + 5) as HTMLElement).dataset.btn };
  });
  expect(r.bx).toBeCloseTo(600 - 600 + 300, 3); // flat: the plane is the window, so the button is exactly where it was laid out
  expect(r.by).toBeCloseTo(200, 3);
  expect(r.atCentre).toBe("1");
  await page.mouse.click(r.x, r.y);
  expect(await page.evaluate(() => (window as unknown as { clicks: string[] }).clicks)).toEqual(["1"]);
});
