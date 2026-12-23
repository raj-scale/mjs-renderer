// The project's own styles (Phase 50.6): `styles/<name>.theme.json`. Pure TypeScript.
import { loadTheme, type LoadedTheme, type RawTheme, ThemeError } from "./theme";
import { BUNDLED_THEMES, bundledThemeNames, lookupTheme } from "./themes";
import { isStyleName, resolveStyle, sameStyle } from "./resolve";

export const STYLES_FOLDER = "styles";
export const STYLE_SUFFIX = ".theme.json";

export const styleFileName = (name: string): string => `${name}${STYLE_SUFFIX}`;
/** The style a file is, or null for a file that is not `<name>.theme.json` with a valid name. */
export function styleNameOf(file: string): string | null {
  if (!file.toLowerCase().endsWith(STYLE_SUFFIX)) return null;
  const name = file.slice(0, -STYLE_SUFFIX.length);
  return isStyleName(name) ? name : null;
}

export interface StyleFile {
  name: string;
  text: string;
}

export const isBundled = (name: string): boolean => bundledThemeNames().some((n) => sameStyle(n, name));

/** What is wrong with a name for a new project style, or null. A bundled name is taken so a copy never shadows its base. */
export function validateStyleName(name: string, existing: readonly string[]): string | null {
  const n = name.trim();
  if (!n) return "Give the style a name.";
  if (n.toLowerCase() === "none" || n.toLowerCase() === "inherit") return `"${n}" is reserved.`;
  if (!isStyleName(n)) return "Use letters, digits, space, - _ . (60 characters at most), starting with a letter or digit.";
  if (isBundled(n) || existing.some((e) => sameStyle(e, n))) return `A style called "${n}" already exists.`;
  return null;
}

/** The project's styles as raw themes by name; a file that is not JSON is left out (it shows as a problem in the list). */
export function rawThemes(files: readonly StyleFile[]): Record<string, RawTheme> {
  const out: Record<string, RawTheme> = {};
  for (const f of files) {
    try {
      const v: unknown = JSON.parse(f.text);
      if (v && typeof v === "object" && !Array.isArray(v)) out[f.name] = v as RawTheme;
    } catch { /* reported by checkThemeText */ }
  }
  return out;
}

/** Finds a theme by name, bundled or the project's, without regard to case. */
export function findRaw(name: string, files: readonly StyleFile[]): RawTheme | undefined {
  const extra = rawThemes(files);
  const key = Object.keys(extra).find((k) => sameStyle(k, name));
  return lookupTheme(bundledThemeNames().find((n) => sameStyle(n, name)) ?? name, key ? { [name]: extra[key]! } : {});
}

export interface ThemeCheck {
  ok: boolean;
  /** Why it cannot be used, with the line when the problem is in the JSON itself. */
  error?: { message: string; line?: number };
  warnings: string[];
  loaded?: LoadedTheme;
}

/**
 * Where JSON text first goes wrong, as a 1-based line, or undefined when it parses. Engines word their errors differently
 * (and some give no position), so this walks the text itself.
 */
export function jsonErrorLine(text: string): number | undefined {
  let i = 0;
  const fail = (): never => { throw i; };
  const ws = () => { while (i < text.length && /\s/.test(text[i]!)) i++; };
  const lit = (w: string) => { if (text.startsWith(w, i)) i += w.length; else fail(); };
  const str = () => {
    if (text[i] !== '"') fail();
    i++;
    while (i < text.length && text[i] !== '"') { if (text[i] === "\n") fail(); i += text[i] === "\\" ? 2 : 1; }
    if (text[i] !== '"') fail();
    i++;
  };
  const value = (): void => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; ws();
      if (text[i] === "}") { i++; return; }
      for (;;) { ws(); str(); ws(); if (text[i] !== ":") fail(); i++; value(); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "}") { i++; return; } fail(); }
    } else if (c === "[") {
      i++; ws();
      if (text[i] === "]") { i++; return; }
      for (;;) { value(); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "]") { i++; return; } fail(); }
    } else if (c === '"') str();
    else if (c === "t") lit("true");
    else if (c === "f") lit("false");
    else if (c === "n") lit("null");
    else { const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i)); if (!m) fail(); i += m![0].length; }
  };
  try {
    value(); ws();
    if (i < text.length) fail();
    return undefined;
  } catch (at) {
    const pos = typeof at === "number" ? Math.min(at, text.length) : 0;
    // an error at the very end, or just after a line break, belongs to the last line that has something on it
    const before = text.slice(0, pos).replace(/\s+$/, "");
    return before.split("\n").length;
  }
}

/** Checks theme text as the editor shows it: JSON, then the theme's own rules, with `extends` resolved against the other styles. */
export function checkThemeText(text: string, others: readonly StyleFile[], self?: string): ThemeCheck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: { message: `Not valid JSON: ${(e instanceof Error ? e.message : String(e)).replace(/ in JSON at position.*$/, "")}`, line: jsonErrorLine(text) }, warnings: [] };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: { message: "A theme is a JSON object." }, warnings: [] };
  const rest = others.filter((f) => !self || !sameStyle(f.name, self));
  try {
    const loaded = loadTheme(raw as RawTheme, (n) => findRaw(n, rest));
    return { ok: true, warnings: loaded.warnings.map((w) => w.message), loaded };
  } catch (e) {
    if (e instanceof ThemeError) return { ok: false, error: { message: e.message }, warnings: [] };
    throw e;
  }
}

const pretty = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

/** A copy of a bundled theme, renamed. It still extends whatever the original extends. */
export function copyOfBundled(bundled: string, newName: string): string {
  const raw = BUNDLED_THEMES[bundled];
  if (!raw) throw new Error(`No bundled style "${bundled}".`);
  const meta = { ...(raw.meta as Record<string, unknown>), name: newName, description: `A copy of ${bundled}.` };
  return pretty({ ...raw, meta });
}

/** A small theme that extends a bundled one and changes the accent: the quickest way to start a style of your own. */
export function starterStyle(name: string, base: string): string {
  return pretty({
    schemaVersion: 1,
    meta: { name, description: "", extends: base },
    tokens: { color: { accent: "#FF8A1F" } },
  });
}

/** The loaded theme for a name (bundled or the project's), or null when it is missing or broken. */
export function loadStyleByName(name: string, files: readonly StyleFile[]): LoadedTheme | null {
  const raw = findRaw(name, files);
  if (!raw) return null;
  try {
    return loadTheme(raw, (n) => findRaw(n, files));
  } catch {
    return null;
  }
}

/** The style a slide is drawn with: its own, else its presentation's. null is plain Mermaid (none chosen, or the named style is missing or broken). */
export function themeOfSlide(slideStyle: string | undefined, presentationStyle: string | undefined, files: readonly StyleFile[]): { name: string; theme: import("./theme").Theme } | null {
  const name = resolveStyle(slideStyle, presentationStyle);
  const loaded = name ? loadStyleByName(name, files) : null;
  return name && loaded ? { name, theme: loaded.theme } : null;
}
