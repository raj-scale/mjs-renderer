import { expect, test } from "@playwright/test";
import fs from "node:fs";

// Phase 45.1 spike: a Mermaid SVG (HTML labels in foreignObject) -> <img> -> WebGL texture, with only some elements visible.
test("an SVG with HTML labels uploads to a WebGL texture without tainting", async ({ page }) => {
  await page.goto("/#/library");
  const svg = fs.readFileSync("tests/fixtures/sample.svg", "utf8");
  const r = await page.evaluate(async (svgText) => {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-99999px;top:0";
    host.innerHTML = svgText;
    document.body.append(host);
    const el = host.querySelector("svg")!;
    const vb = el.viewBox.baseVal;
    const w = Math.round(vb.width * 2), h = Math.round(vb.height * 2);
    el.setAttribute("width", String(w));
    el.setAttribute("height", String(h));
    el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const tryUp = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      let tainted = false, ink = 0;
      try { const d = ctx.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++; } catch { tainted = true; }
      const gl = document.createElement("canvas").getContext("webgl2")!;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      let up = "ok";
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); } catch (e) { up = String(e).slice(0, 60); }
      return { tainted, ink, up };
    };
    const xml = new XMLSerializer().serializeToString(el);
    const dataUrl = await tryUp("data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml));
    // option A: replace each foreignObject by SVG text
    const fos = [...el.querySelectorAll("foreignObject")] as SVGForeignObjectElement[];
    for (const fo of fos) {
      const lab = fo.querySelector("div,span,p") as HTMLElement | null;
      const cs = lab ? getComputedStyle(lab) : null;
      const lines = (lab?.innerHTML ?? "").split(/<br\s*\/?>/i).map((l) => l.replace(/<[^>]+>/g, "").trim()).filter(Boolean);
      const bw = Number(fo.getAttribute("width")), bh = Number(fo.getAttribute("height"));
      const fs = parseFloat(cs?.fontSize ?? "16");
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("text-anchor", "middle");
      t.setAttribute("font-size", String(fs));
      t.setAttribute("font-family", cs?.fontFamily ?? "sans-serif");
      t.setAttribute("fill", cs?.color ?? "#000");
      lines.forEach((ln, i) => {
        const ts = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
        ts.setAttribute("x", String(bw / 2));
        ts.setAttribute("y", String(bh / 2 + (i - (lines.length - 1) / 2) * fs * 1.2 + fs * 0.35));
        ts.textContent = ln;
        t.append(ts);
      });
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("transform", `translate(${fo.getAttribute("x") ?? 0},${fo.getAttribute("y") ?? 0})`);
      g.append(t);
      fo.replaceWith(g);
    }
    const textOnly = await tryUp("data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(el)));
    return { w, h, dataUrl, textOnly, labels: fos.length, max: 0 };
  }, svg);
  console.log("SPIKE", JSON.stringify(r));
  expect(r.textOnly.tainted).toBe(false);
});
