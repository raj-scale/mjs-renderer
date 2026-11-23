/**
 * CSS inside an imported SVG is untrusted and global: an inlined `<style>` applies to the whole page, so a rule
 * like `rect { fill: red }` would restyle the app. These pure helpers make it safe: `cleanCss` removes what can
 * load or run things, `scopeCss` confines every rule to the diagram.
 */

/** The class every imported SVG's root carries; `scopeCss` prefixes selectors with `svg.dp-svg`. */
export const SVG_SCOPE = "svg.dp-svg";

/** Removes `@import`, scripting hooks, and any `url()` that is not a same-document reference or an embedded image. */
export function cleanCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import\b[^;{]*;?/gi, "")
    .replace(/expression\s*\(/gi, "blocked(")
    .replace(/javascript\s*:/gi, "blocked:")
    .replace(/-moz-binding\s*:[^;}]*/gi, "")
    .replace(/behavior\s*:[^;}]*/gi, "")
    .replace(/url\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (m, _q, target: string) => (isSafeUrl(target.trim()) ? m : "none"));
}

/** A reference that stays inside the document (`#id`) or an embedded raster or SVG image. */
export function isSafeUrl(url: string): boolean {
  return url.startsWith("#") || /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(url);
}

const KEEP_AS_IS = /^@(?:-webkit-)?(?:font-face|keyframes)\b/i;
const NESTING = /^@(?:media|supports)\b/i;
const ROOT_SELECTORS = new Set(["svg", ":root", "html", "body", "*|svg"]);

function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === sep && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** Index of the `}` that closes the `{` at `open`, or -1. */
function closing(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

/** Prefixes every selector so the rules apply only inside the imported diagram. Unknown at-rules are dropped. */
export function scopeCss(css: string, scope = SVG_SCOPE): string {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let out = "";
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    const semi = text.indexOf(";", i);
    if (open < 0) break;
    if (semi >= 0 && semi < open) {
      i = semi + 1; // a statement at-rule such as @charset or @namespace
      continue;
    }
    const head = text.slice(i, open).trim();
    const end = closing(text, open);
    if (end < 0) break;
    const body = text.slice(open + 1, end);
    i = end + 1;
    if (head.startsWith("@")) {
      if (KEEP_AS_IS.test(head)) out += `${head}{${body}}\n`;
      else if (NESTING.test(head)) out += `${head}{${scopeCss(body, scope)}}\n`;
      continue;
    }
    const selectors = splitTop(head, ",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (ROOT_SELECTORS.has(s) ? scope : `${scope} ${s}`));
    if (selectors.length) out += `${selectors.join(", ")}{${body}}\n`;
  }
  return out;
}
