import DOMPurify from "dompurify";
import { cleanCss, isSafeUrl, scopeCss } from "./css";

/** Largest SVG text accepted. A diagram with more than this is not something to present step by step. */
export const MAX_SVG_BYTES = 5_000_000;

export interface PreparedSvg {
  /** Safe markup: sanitised, scoped CSS, a viewBox, fluid width, the `dp-svg` class on the root. */
  svg: string;
  /** Things removed or assumed, in plain words, for the import screen. */
  warnings: string[];
}

const SVG_NS = "http://www.w3.org/2000/svg";
const FORBID_TAGS = [
  "script", "iframe", "object", "embed", "form", "input", "button", "textarea", "select", "audio", "video", "link", "meta", "base",
  // Animations can set `href` or event handlers, and would fight the reveal's opacity anyway.
  "animate", "set", "animatemotion", "animatetransform", "discard",
  // HTML inside SVG is the classic route for mutation XSS, so it is not imported at all (DOMPurify refuses it too).
  "foreignobject",
];
const URL_ATTRS = ["href", "xlink:href", "src"];

/**
 * Turns untrusted SVG text into safe, normalised SVG markup, or throws an Error saying why not.
 * Used for every SVG before it is inlined into the page: the importer, and the player screens.
 */
export function sanitizeSvg(text: string): PreparedSvg {
  if (text.length > MAX_SVG_BYTES) throw new Error(`This SVG is larger than ${MAX_SVG_BYTES / 1_000_000} MB.`);
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const top = doc.documentElement;
  if (doc.querySelector("parsererror") || !top || top.localName !== "svg" || top.namespaceURI !== SVG_NS) {
    throw new Error("This is not a valid SVG file. It must start with an <svg> element in the SVG namespace.");
  }

  const warnings: string[] = [];
  const removed = { external: 0, foreign: false, animation: false };
  const note = (k: keyof typeof removed) => (k === "external" ? (removed.external += 1) : (removed[k] = true));

  const purify = DOMPurify(window);
  purify.addHook("uponSanitizeElement", (_node, data) => {
    const tag = data.tagName;
    if (tag === "foreignobject") note("foreign");
    if (["animate", "set", "animatemotion", "animatetransform"].includes(tag)) note("animation");
  });
  purify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    const picture = el.localName === "image" || el.localName === "img";
    for (const a of URL_ATTRS) {
      const raw = el.getAttribute(a);
      if (raw === null) continue;
      const v = raw.trim();
      // Pictures may embed an image; links may go to http(s) or inside the file; everything else only inside the file.
      const ok = picture ? isSafeUrl(v) : el.localName === "a" ? v.startsWith("#") || /^https?:/i.test(v) : v.startsWith("#");
      if (!ok) {
        el.removeAttribute(a);
        note("external");
      } else if (el.localName === "a") el.setAttribute("rel", "noopener noreferrer");
    }
    // A picture or use element left with no source draws nothing.
    if ((picture || el.localName === "use") && !URL_ATTRS.some((a) => el.hasAttribute(a))) el.remove();
    const style = el.getAttribute("style");
    if (style !== null) el.setAttribute("style", cleanCss(style));
    for (const attr of ["fill", "stroke", "filter", "mask", "clip-path", "marker-start", "marker-mid", "marker-end"]) {
      const v = el.getAttribute(attr);
      if (v && /url\(/i.test(v) && cleanCss(v) !== v) {
        el.removeAttribute(attr);
        note("external");
      }
    }
  });
  // The XML parse above only validates. The sanitising parse is DOMPurify's own.
  const body = purify.sanitize(text, {
    RETURN_DOM: true,
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    ADD_TAGS: ["style"],
    FORBID_TAGS,
    KEEP_CONTENT: false,
    FORBID_ATTR: ["xml:base"],
    ALLOW_DATA_ATTR: false,
    // Ids such as "title" would be stripped as DOM clobbering. The renderer prefixes every id before inlining, which removes the risk and keeps the ids usable as element keys.
    SANITIZE_DOM: false,
  }) as HTMLElement;
  purify.removeAllHooks();
  const root = body.querySelector("svg");
  if (!root) throw new Error("Nothing was left of this SVG after removing unsafe content.");

  for (const style of Array.from(root.querySelectorAll("style"))) {
    const css = scopeCss(cleanCss(style.textContent ?? ""));
    if (css.trim()) style.textContent = css;
    else style.remove();
  }
  if (removed.external) warnings.push(`Removed ${removed.external} reference${removed.external === 1 ? "" : "s"} to outside files. Only embedded images and links within the file are kept.`);
  if (removed.animation) warnings.push("Removed animation elements; the player controls what moves.");
  if (removed.foreign) warnings.push("Removed HTML text (foreignObject), which is not supported. Text that has a plain SVG fallback is kept; otherwise export the diagram with HTML labels off.");

  normalise(root, warnings);
  return { svg: new XMLSerializer().serializeToString(root), warnings };
}

const num = (v: string | null) => {
  const m = v === null ? null : /^\s*([\d.]+)\s*(px)?\s*$/.exec(v);
  return m ? parseFloat(m[1]) : null;
};

/** Gives the root a viewBox (from width and height when missing), fluid width, and the scope class. */
function normalise(root: Element, warnings: string[]) {
  let vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
    const w = num(root.getAttribute("width")), h = num(root.getAttribute("height"));
    if (w && h) vb = [0, 0, w, h];
    else {
      vb = [0, 0, 800, 600];
      warnings.push("This SVG has no viewBox or pixel size, so 800 by 600 was assumed. Part of it may be cut off.");
    }
    root.setAttribute("viewBox", vb.join(" "));
  }
  root.removeAttribute("height");
  root.setAttribute("width", "100%");
  const style = (root.getAttribute("style") ?? "").replace(/(^|;)\s*max-width\s*:[^;]*/gi, "");
  root.setAttribute("style", `${style ? style.replace(/;?\s*$/, ";") : ""}max-width:${Math.round(vb[2])}px`);
  root.setAttribute("class", [...new Set(["dp-svg", ...(root.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)])].join(" "));
}
