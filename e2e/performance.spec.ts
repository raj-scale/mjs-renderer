import { expect, test } from "@playwright/test";
import { freshLibrary, seedPresentation } from "./helpers";

// 30 levels x 10 nodes, 2 edges per node: 300 nodes + 580 edges = 880 elements, well above a typical diagram.
const LEVELS = 30, WIDTH = 10, GROUPS = 10;
const source = () => {
  const lines = ["flowchart TD"];
  for (let l = 0; l < LEVELS - 1; l++)
    for (let w = 0; w < WIDTH; w++) {
      lines.push(`  N${l}_${w}[Node ${l}-${w}] --> N${l + 1}_${w}`);
      lines.push(`  N${l}_${w} --> N${l + 1}_${(w + 1) % WIDTH}`);
    }
  return lines.join("\n");
};

test("a large diagram renders, selects, and steps quickly", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
  const src = source();

  // render, index, and show/hide timings on the real modules
  const t = await page.evaluate(async (src) => {
    const { renderDiagram } = await import("/src/diagram/render.ts");
    const { applyVisibility } = await import("/src/diagram/apply.ts");
    const t0 = performance.now();
    const r = await renderDiagram(src);
    const t1 = performance.now();
    const host = document.createElement("div");
    host.innerHTML = r.svg;
    document.body.append(host);
    const idx = r.buildIndex(host.querySelector("svg") as unknown as SVGElement);
    const t2 = performance.now();
    const keys = [...idx.elements.keys()];
    applyVisibility(idx, new Set(keys.slice(0, keys.length / 2)), "animated");
    const t3 = performance.now();
    host.remove();
    return { keys, render: t1 - t0, index: t2 - t1, apply: t3 - t2 };
  }, src);
  console.log(`elements=${t.keys.length} render=${Math.round(t.render)}ms index=${Math.round(t.index)}ms apply=${Math.round(t.apply)}ms`);
  expect(t.keys.length).toBe(880);
  expect(t.render).toBeLessThan(5000);
  expect(t.index).toBeLessThan(200);
  expect(t.apply).toBeLessThan(100);

  // 10 groups of 88 elements each
  const per = t.keys.length / GROUPS;
  const groups = Array.from({ length: GROUPS }, (_, i) => t.keys.slice(i * per, (i + 1) * per));
  await seedPresentation(page, "big", src, groups);

  // selection feedback in the setup screen
  await page.goto("/#/setup/big");
  await expect(page.locator('.diagram [data-dp-key="n:N0_0"]').first()).toBeVisible({ timeout: 30_000 });
  const select = await page.evaluate(async () => {
    const el = document.querySelector('.diagram [data-dp-key="n:N3_3"]')!;
    const t0 = performance.now();
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { ms: performance.now() - t0, selected: document.querySelectorAll(".diagram [data-selected]").length };
  });
  console.log(`select feedback=${Math.round(select.ms)}ms`);
  expect(select.selected).toBeGreaterThan(0);
  expect(select.ms).toBeLessThan(250);

  // control -> presentation step latency (story E5-S2 targets 200 ms)
  await page.goto("/#/library");
  await page.getByRole("row", { name: /big/ }).getByRole("button", { name: "Present" }).click();
  await expect(page.getByRole("button", { name: /Open presentation window/ })).toBeEnabled({ timeout: 60_000 });
  const [pres] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: /Open presentation window/ }).click()]);
  await expect(pres.getByTestId("presentation").locator(".static-diagram svg")).toBeVisible({ timeout: 30_000 });
  await pres.waitForFunction(() => document.querySelectorAll("[data-dp-key]").length > 0);

  const latencies: number[] = [];
  for (let n = 1; n <= 3; n++) {
    const want = per * n;
    const started = Date.now();
    await page.getByRole("button", { name: "Next ▶" }).click();
    await pres.waitForFunction(
      (want) => new Set([...document.querySelectorAll<SVGElement>("[data-dp-key]")].filter((e) => getComputedStyle(e).opacity === "1").map((e) => e.dataset.dpKey)).size === want,
      want,
      { polling: "raf" },
    );
    latencies.push(Date.now() - started);
  }
  console.log(`step latency (ms): ${latencies.join(", ")}`);
  expect(Math.max(...latencies)).toBeLessThan(500); // target 200 ms; the margin absorbs test-harness overhead
});
