import { drawProp } from "../ui/propLayer";
import { canvasImageProp, elementToProp, endStateProps, isAnimated, TRANSPARENT, type Template } from "../model/template";
import type { Prop } from "../model/effects";

export const THUMB_BOX = { w: 480, h: 720 };
const NS = "http://www.w3.org/2000/svg";

export const blobToDataUrl = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** Draws an SVG element's serialisation to a PNG `w` by `h` (twice that in pixels, so it stays sharp), on white. */
export async function svgToThumbnail(root: Element, w: number, h: number): Promise<Blob> {
  root.setAttribute("xmlns", NS);
  root.setAttribute("width", String(w));
  root.setAttribute("height", String(h));
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(root));
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The browser cannot draw the thumbnail.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("The thumbnail could not be saved."))), "image/png"));
}

/** The size a canvas of this shape gets in a thumbnail: as wide as possible within 480 by 720. */
export function thumbSize(width: number, height: number): { w: number; h: number } {
  const k = Math.min(THUMB_BOX.w / width, THUMB_BOX.h / height);
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}

/** Props drawn into an SVG the way the presentation does, every one visible; images come from `images` (file name to data URL). */
export function drawPropsInto(svg: Element, props: readonly Prop[], images: Readonly<Record<string, string>>, ownerDoc: Document = document): void {
  const layer = ownerDoc.createElementNS(NS, "g");
  for (const p of props) layer.append(ownerDoc.importNode(drawProp(p, images), true));
  svg.append(layer);
}

/** A picture of a template: its background (a chequerboard when transparent, so white text still shows) and every element. */
export async function renderTemplateThumbnail(t: Template, images: Readonly<Record<string, Blob>>): Promise<Blob> {
  const { width, height, background } = t.canvas;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const urls: Record<string, string> = {};
  for (const [name, blob] of Object.entries(images)) urls[name] = await blobToDataUrl(blob);
  const bg = document.createElementNS(NS, "rect");
  for (const [k, v] of [["x", 0], ["y", 0], ["width", width], ["height", height]] as const) bg.setAttribute(k, String(v));
  if (background === TRANSPARENT) {
    const size = Math.max(8, width / 40);
    const defs = document.createElementNS(NS, "defs");
    defs.innerHTML = `<pattern id="chk" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse"><rect width="${size * 2}" height="${size * 2}" fill="#ffffff"/><rect width="${size}" height="${size}" fill="#9ca3af"/><rect x="${size}" y="${size}" width="${size}" height="${size}" fill="#9ca3af"/></pattern>`;
    svg.append(defs);
    bg.setAttribute("fill", "url(#chk)");
  } else bg.setAttribute("fill", background);
  svg.append(bg);
  const picture = canvasImageProp(t);
  drawPropsInto(svg, [...(picture ? [picture] : []), ...(isAnimated(t) ? endStateProps(t).filter((p) => p.id !== "background-image") : Object.entries(t.elements).map(([id, e]) => elementToProp(id, e)))], urls);
  const { w, h } = thumbSize(width, height);
  return svgToThumbnail(svg, w, h);
}
