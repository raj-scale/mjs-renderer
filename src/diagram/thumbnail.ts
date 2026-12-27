import { renderDiagram } from "./render";
import { viewBoxOfText } from "./extent";
import type { Layout } from "./direction";
import type { SourceKind } from "../model/presentation";
import { isPinned, type Prop } from "../model/effects";
import { blobToDataUrl, drawPropsInto, svgToThumbnail } from "./templateThumbnail";

export const THUMB_WIDTH = 960;

/**
 * A picture of the whole diagram (every element shown, no props) as a PNG about 960 pixels wide (big enough to read when enlarged), on a white ground so it reads in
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
    // props are part of the picture (a slide made from a template is nothing but props); pinned ones sit in a window corner, so they are drawn separately below
    const urls: Record<string, string> = {};
    for (const [name, blob] of Object.entries(extra.images)) urls[name] = await blobToDataUrl(blob);
    // a pinned text (the slide's title) is drawn where it sits in the window: its inset and size are percentages of the window's width
    const unit = box.w / 100;
    const pinnedText = extra.props.filter(isPinned).flatMap((p): Prop[] => {
      if (p.kind !== "text" || !p.pin) return [];
      const { pin, ...rest } = p;
      const size = pin.size * unit, inset = (pin.inset + (pin.dx ?? 0)) * unit, insetY = (pin.inset + (pin.dy ?? 0)) * unit;
      const wide = Math.max(...p.text.split("\n").map((l) => l.length)) * size * 0.55;
      const x = pin.corner[1] === "l" ? box.x + inset : box.x + box.w - inset - wide;
      const y = pin.corner[0] === "t" ? box.y + insetY : box.y + box.h - insetY - size * 1.25 * p.text.split("\n").length;
      return [{ ...rest, x, y, fontSize: size } as Prop];
    });
    drawPropsInto(root, [...extra.props.filter((p) => !isPinned(p)), ...pinnedText], urls, doc);
  }
  return svgToThumbnail(root, w, h);
}
