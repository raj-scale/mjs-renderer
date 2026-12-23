import { applyVisibility } from "../diagram/apply";
import { flowTarget } from "../diagram/flowTarget";
import { unionRect } from "../diagram/geometry";
import { applyOffsets, type Offsets } from "../diagram/reposition";
import type { Rendered } from "../diagram/render";
import { rasterSize, type DiagramBox, type PacketEdge } from "../model/depth";
import { drawProps, type EffectView } from "./propLayer";
import type { ElementKey } from "../model/presentation";

/**
 * Draws each layer of the depth view (Phase 45) to an image: the diagram with only that layer's elements showing. The SVG is serialised to a
 * `data:` URL (a `blob:` URL would taint the canvas and WebGL would refuse it, Phase 45.1; a `data:` one does not, and keeps the HTML labels).
 * Also measures where each layer's elements are, in the diagram's units, so the camera knows what to look at.
 */
export interface Raster {
  vb: DiagramBox;
  /** One per layer; null for a layer with nothing to draw. */
  images: (HTMLImageElement | null)[];
  boxes: (DiagramBox | null)[];
  /** The connectors, sampled along their paths, for the packets. */
  edges: PacketEdge[];
  /** The pixel size the layers were drawn at (the pen texture uses the same). */
  size: { w: number; h: number };
}

export async function rasterLayers(rendered: Rendered, layers: readonly (readonly ElementKey[])[], offsets: Offsets | undefined, cancelled: () => boolean): Promise<Raster | null> {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none";
  host.setAttribute("aria-hidden", "true");
  host.innerHTML = rendered.svg;
  document.body.append(host);
  try {
    const svg = host.querySelector("svg") as SVGSVGElement | null;
    if (!svg) return null;
    const v = svg.viewBox.baseVal;
    const vb: DiagramBox = { x: v.x, y: v.y, w: v.width, h: v.height };
    if (!(vb.w > 0 && vb.h > 0)) return null;
    const size = rasterSize(vb, layers.length);
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("width", String(size.w));
    svg.setAttribute("height", String(size.h));
    svg.style.cssText = "max-width:none;overflow:visible";
    const idx = rendered.buildIndex(svg);
    applyOffsets(idx, offsets ?? {});
    // measure first, with everything laid out
    const at = svg.getBoundingClientRect();
    const boxes = layers.map((keys) => {
      const els = keys.flatMap((k) => idx.elements.get(k)?.els ?? []);
      const r = unionRect(els);
      if (!r || at.width <= 0 || at.height <= 0) return null;
      const sx = vb.w / at.width, sy = vb.h / at.height;
      return { x: vb.x + (r.left - at.left) * sx, y: vb.y + (r.top - at.top) * sy, w: (r.right - r.left) * sx, h: (r.bottom - r.top) * sy };
    });
    // sample each connector along its path, in the diagram's units (the CTM maps the path's own space to the outer svg's pixels)
    const edges: PacketEdge[] = [];
    layers.forEach((keys, layer) => {
      for (const k of keys) {
        const e = idx.elements.get(k);
        if (!e || e.kind !== "edge") continue;
        const path = flowTarget(e.els) as unknown as SVGGeometryElement | undefined;
        const m = (path as unknown as SVGGraphicsElement | undefined)?.getCTM?.();
        if (!path || !m || typeof path.getTotalLength !== "function") continue;
        const total = path.getTotalLength();
        if (!(total > 0)) continue;
        const n = Math.max(2, Math.min(40, Math.ceil(total / 12)));
        const pts: [number, number][] = [];
        for (let i = 0; i <= n; i++) {
          const q = path.getPointAtLength((total * i) / n).matrixTransform(m);
          pts.push([vb.x + (q.x * vb.w) / size.w, vb.y + (q.y * vb.h) / size.h]); // the CTM is in the svg's pixels, not its viewBox units
        }
        edges.push({ layer, pts, key: k, to: idx.structure.edges.get(k)?.to });
      }
    });
    const images: (HTMLImageElement | null)[] = [];
    for (const keys of layers) {
      if (cancelled()) return null;
      if (keys.length === 0) { images.push(null); continue; }
      applyVisibility(idx, new Set(keys), "instant");
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await img.decode();
      images.push(img);
    }
    return { vb, images, boxes, edges, size: { w: size.w, h: size.h } };
  } finally {
    host.remove();
  }
}

const dataUrls = new Map<string, Promise<string>>();
/** An image's bytes as a `data:` URL. An SVG drawn as an image cannot load a `blob:` or `http:` address, so images must travel inside it. */
function inline(url: string): Promise<string> {
  let p = dataUrls.get(url);
  if (!p) {
    p = fetch(url).then((r) => r.blob()).then((b) => new Promise<string>((res, rej) => {
      const f = new FileReader();
      f.onload = () => res(String(f.result));
      f.onerror = () => rej(f.error);
      f.readAsDataURL(b);
    }));
    dataUrls.set(url, p);
  }
  return p;
}

/**
 * The props of a step (text, images and drawings, not the pinned ones) as one image the size of the diagram: the diagram's SVG with its
 * drawing removed and the props drawn into it. Effect animations show their end state. Null when there is nothing to draw.
 */
export async function rasterProps(rendered: Rendered, fx: EffectView | undefined, layerCount: number, cancelled: () => boolean): Promise<HTMLImageElement | null> {
  if (!fx || !fx.props.some((p) => fx.shown.has(p.id) || fx.ghost)) return null;
  const urls: Record<string, string> = {};
  for (const [name, url] of Object.entries(fx.urls)) {
    try { urls[name] = await inline(url); } catch { /* an image that cannot be read is simply not drawn */ }
  }
  if (cancelled()) return null;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none";
  host.setAttribute("aria-hidden", "true");
  host.innerHTML = rendered.svg;
  document.body.append(host);
  try {
    const svg = host.querySelector("svg") as SVGSVGElement | null;
    if (!svg) return null;
    const v = svg.viewBox.baseVal;
    const size = rasterSize({ w: v.width, h: v.height }, layerCount);
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("width", String(size.w));
    svg.setAttribute("height", String(size.h));
    svg.style.cssText = "max-width:none;overflow:visible";
    for (const c of Array.from(svg.children)) if (!/^(defs|style)$/i.test(c.localName)) c.remove();
    drawProps(svg, { ...fx, urls, arriving: null }, false);
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    return img;
  } finally {
    host.remove();
  }
}

/**
 * The highlighted elements as one image the size of the diagram: only they are visible, each with the same amber glow the flat view gives
 * (`[data-highlight]` is a stylesheet rule, which an SVG drawn as an image does not see, so the filter is set on the element itself).
 */
export async function rasterHighlights(rendered: Rendered, keys: ReadonlySet<ElementKey>, offsets: Offsets | undefined, layerCount: number, cancelled: () => boolean): Promise<HTMLImageElement | null> {
  if (keys.size === 0) return null;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none";
  host.setAttribute("aria-hidden", "true");
  host.innerHTML = rendered.svg;
  document.body.append(host);
  try {
    const svg = host.querySelector("svg") as SVGSVGElement | null;
    if (!svg) return null;
    const v = svg.viewBox.baseVal;
    const size = rasterSize({ w: v.width, h: v.height }, layerCount);
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("width", String(size.w));
    svg.setAttribute("height", String(size.h));
    svg.style.cssText = "max-width:none;overflow:visible";
    const idx = rendered.buildIndex(svg);
    applyOffsets(idx, offsets ?? {});
    applyVisibility(idx, new Set(keys), "instant");
    for (const k of keys) for (const e of idx.elements.get(k)?.els ?? []) (e as SVGElement).style.setProperty("filter", "drop-shadow(0 0 5px #f59e0b) drop-shadow(0 0 10px #f59e0b)");
    if (cancelled()) return null;
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    return img;
  } finally {
    host.remove();
  }
}
