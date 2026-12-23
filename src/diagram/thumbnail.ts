import { renderDiagram } from "./render";
import { viewBoxOfText } from "./extent";
import type { Layout } from "./direction";
import type { SourceKind } from "../model/presentation";
import { isPinned, type Prop } from "../model/effects";
import { blobToDataUrl, drawPropsInto, svgToThumbnail } from "./templateThumbnail";

export const THUMB_WIDTH = 480;

/**
 * A picture of the whole diagram (every element shown, no props) as a PNG about 480 pixels wide, on a white ground so it reads in
 * both themes. Throws when the diagram does not render or the browser cannot draw it.
 */
export async function renderThumbnail(source: string, kind: SourceKind, layout: Layout = "written", extra?: { props: readonly Prop[]; images: Readonly<Record<string, Blob>> }): Promise<Blob> {
  const rendered = await renderDiagram(source, layout, kind);
  const box = viewBoxOfText(rendered.svg);
  if (!box || !(box.w > 0) || !(box.h > 0)) throw new Error("The diagram has no size to draw.");
  const doc = new DOMParser().parseFromString(rendered.svg, "image/svg+xml");
  const root = doc.documentElement;
  const w = THUMB_WIDTH;
  const h = Math.max(1, Math.round((THUMB_WIDTH * box.h) / box.w));
  root.setAttribute("preserveAspectRatio", "xMidYMid meet");
  root.removeAttribute("style");
  if (extra && extra.props.length > 0) {
    // props are part of the picture (a slide made from a template is nothing but props); pinned ones sit in a window corner, so they are left out
    const urls: Record<string, string> = {};
    for (const [name, blob] of Object.entries(extra.images)) urls[name] = await blobToDataUrl(blob);
    drawPropsInto(root, extra.props.filter((p) => !isPinned(p)), urls, doc);
  }
  return svgToThumbnail(root, w, h);
}
