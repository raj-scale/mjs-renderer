// Which diagram style a slide uses (Phase 50.5). Pure TypeScript.
//
// A presentation names a style in `presentation.yaml` (`style: modern-dark-lime`). A slide's `.json` may override it with
// `style`: a style name, `none` (plain Mermaid, whatever the presentation says), or nothing, which means inherit. A
// presentation with no style, or `none`, shows plain Mermaid, so existing presentations look as they did.
import { z } from "zod";

export const STYLE_NONE = "none";
export const STYLE_INHERIT = "inherit";

/** Letters, digits, space, `-`, `_` and `.`, up to 60 characters: it names a file (`styles/<name>.theme.json`) as well. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,59}$/;

/** A style name, or `none`. `inherit` is the absence of a value and is never stored. */
export const StyleNameSchema = z.string().regex(NAME, "A style name uses letters, digits, space, - _ . (60 characters at most).").refine((n) => n.toLowerCase() !== STYLE_INHERIT, "inherit means no value; leave it out.");

export const isStyleName = (s: string): boolean => NAME.test(s) && s.toLowerCase() !== STYLE_INHERIT;

/** Style names are compared without regard to case, like library names. */
export const sameStyle = (a: string | undefined, b: string | undefined): boolean => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

/**
 * The style to draw a slide with, or null for plain Mermaid.
 * `slide` is `Meta.style` and `presentation` is the presentation's `style`.
 */
export function resolveStyle(slide: string | undefined, presentation: string | undefined): string | null {
  const pick = slide !== undefined && slide.toLowerCase() !== STYLE_INHERIT ? slide : presentation;
  return pick === undefined || pick.trim() === "" || pick.toLowerCase() === STYLE_NONE ? null : pick;
}

/** Where the style a slide shows comes from, for the pickers: "its own", "the presentation's", or neither. */
export function styleSource(slide: string | undefined, presentation: string | undefined): "slide" | "presentation" | "none" {
  if (slide !== undefined && slide.toLowerCase() !== STYLE_INHERIT) return "slide";
  return resolveStyle(undefined, presentation) === null ? "none" : "presentation";
}
