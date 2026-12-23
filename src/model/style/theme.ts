// Diagram style themes (Phase 50.1; spec "Mermaid Modern", section 6). Pure TypeScript: no DOM, no React.
// A theme is JSON. `loadTheme` merges `extends`, resolves `{token.path}` references and validates the result.
import { z } from "zod";

export class ThemeError extends Error {
  constructor(public code: "THEME_REF" | "THEME_SCHEMA" | "THEME_EXTENDS", message: string) {
    super(message);
    this.name = "ThemeError";
  }
}

export interface ThemeWarning {
  code: "CONTRAST";
  message: string;
}

/** A raw theme file, before anything is merged or resolved. */
export type RawTheme = Record<string, unknown>;

const TOKEN_GROUPS = ["color", "alpha", "font", "type", "radius", "stroke"] as const;

const TypeToken = z.object({
  font: z.string(),
  size: z.number().positive(),
  weight: z.number().optional(),
  tracking: z.number().optional(), // em
  lineHeight: z.number().positive().optional(),
  lineHeightUnit: z.enum(["px", "em"]).optional(),
});

const Section = z.looseObject({});
const Tone = z.looseObject({ color: z.string() });

export const ThemeSchema = z.looseObject({
  schemaVersion: z.literal(1),
  meta: z.looseObject({ name: z.string().min(1), description: z.string().optional(), extends: z.string().nullish() }),
  tokens: z.object({
    color: z.record(z.string(), z.string()),
    alpha: z.record(z.string(), z.number().min(0).max(1)),
    font: z.record(z.string(), z.string()),
    type: z.record(z.string(), TypeToken),
    radius: z.record(z.string(), z.number()),
    stroke: z.record(z.string(), z.number()),
  }),
  frame: Section,
  tones: z.looseObject({ go: Tone, reject: Tone, neutral: Tone }),
  components: z.looseObject({ card: Section, question: Section, terminal: Section, reject: Section, chip: Section, zone: Section, edge: Section }),
  mapping: Section,
  text: Section,
  layout: Section,
  presentation: Section,
  shots: Section,
  profiles: z.record(z.string(), z.looseObject({ width: z.number().positive(), height: z.number().positive() })).refine((p) => Object.keys(p).length > 0, "at least one profile"),
  output: Section,
});

export type Theme = z.infer<typeof ThemeSchema>;

export interface LoadedTheme {
  theme: Theme;
  warnings: ThemeWarning[];
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Deep-merges objects; arrays and scalars in `over` replace those in `base`. */
export function mergeThemes(base: RawTheme, over: RawTheme): RawTheme {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = isObject(v) && isObject(base[k]) ? mergeThemes(base[k] as RawTheme, v) : v;
  }
  return out;
}

/**
 * Follows `meta.extends` through `lookup` (a name or path to a raw theme) and returns one merged theme.
 * A cycle, or a base that `lookup` cannot find, is an error.
 */
export function flattenExtends(raw: RawTheme, lookup: (name: string) => RawTheme | undefined): RawTheme {
  const chain: RawTheme[] = [];
  const seen = new Set<string>();
  let current: RawTheme | undefined = raw;
  while (current) {
    chain.push(current);
    const meta = current.meta;
    const parent: unknown = isObject(meta) ? meta.extends : undefined;
    if (typeof parent !== "string" || parent === "") break;
    if (seen.has(parent)) throw new ThemeError("THEME_EXTENDS", `Theme "extends" forms a cycle at "${parent}".`);
    seen.add(parent);
    current = lookup(parent);
    if (!current) throw new ThemeError("THEME_EXTENDS", `Theme extends "${parent}", which was not found.`);
  }
  // the root of the chain first, the theme itself last
  return chain.reduceRight<RawTheme>((acc, t) => mergeThemes(acc, t), {});
}

const REF = /\{([A-Za-z][\w]*(?:\.[\w]+)+)\}/g;

function lookupPath(tokens: unknown, path: string[]): unknown {
  let cur: unknown = tokens;
  for (const p of path) {
    if (!isObject(cur) || !(p in cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

/**
 * Replaces `{group.name}` references with token values. Only paths that start with a token group
 * (color, alpha, font, type, radius, stroke) are references; other braces are format placeholders
 * such as `{n:02}` or `{kept}` and are left alone. A value that is exactly one reference keeps its type.
 */
export function resolveRefs<T>(value: T, tokens: unknown, where = ""): T {
  const walk = (v: unknown, at: string): unknown => {
    if (typeof v === "string") {
      const one = /^\{([A-Za-z]\w*(?:\.\w+)+)\}$/.exec(v);
      const isRef = (path: string) => (TOKEN_GROUPS as readonly string[]).includes(path.split(".")[0]);
      const fetch = (path: string) => {
        const found = lookupPath(tokens, path.split("."));
        if (found === undefined) throw new ThemeError("THEME_REF", `Unresolved token reference {${path}}${at ? ` at ${at}` : ""}.`);
        return found;
      };
      if (one && isRef(one[1])) return fetch(one[1]);
      return v.replace(REF, (whole, path: string) => {
        if (!isRef(path)) return whole;
        const found = fetch(path);
        if (typeof found === "object") throw new ThemeError("THEME_REF", `Token {${path}} is not a single value${at ? ` (at ${at})` : ""}.`);
        return String(found);
      });
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${at}[${i}]`));
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, at ? `${at}.${k}` : k)]));
    return v;
  };
  return walk(value, where) as T;
}

/** Parses `#RGB` or `#RRGGBB`; anything else (a gradient, a name) is not checked for contrast. */
function parseHex(c: string): [number, number, number] | undefined {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio, or undefined when either colour is not a hex value. */
export function contrastRatio(a: string, b: string): number | undefined {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return undefined;
  const [hi, lo] = [luminance(pa), luminance(pb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Section 6: `ink` on `bg` at least 4.5:1, each tone colour on `bg` at least 3:1. Warnings, never errors. */
export function contrastWarnings(theme: Theme): ThemeWarning[] {
  const out: ThemeWarning[] = [];
  const { bg, ink } = theme.tokens.color;
  if (!bg) return out;
  const check = (label: string, fg: string | undefined, min: number) => {
    if (!fg) return;
    const r = contrastRatio(fg, bg);
    if (r !== undefined && r < min) out.push({ code: "CONTRAST", message: `${label} (${fg}) on ${bg} is ${r.toFixed(2)}:1, below ${min}:1.` });
  };
  check("ink", ink, 4.5);
  for (const [name, tone] of Object.entries(theme.tones)) check(`tone ${name}`, (tone as { color: string }).color, 3);
  return out;
}

/**
 * Loads a raw theme: merges `extends`, resolves references, validates, and reports contrast warnings.
 * Throws a ThemeError with a readable message when the theme is unusable.
 */
export function loadTheme(raw: RawTheme, lookup: (name: string) => RawTheme | undefined = () => undefined): LoadedTheme {
  const merged = flattenExtends(raw, lookup);
  const tokens = merged.tokens;
  const resolved = resolveRefs({ ...merged, tokens: undefined }, tokens);
  const parsed = ThemeSchema.safeParse({ ...resolved, tokens });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ThemeError("THEME_SCHEMA", `Invalid theme at ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  return { theme: parsed.data, warnings: contrastWarnings(parsed.data) };
}

/** A type token with the font stack looked up and tracking turned into pixels (`letter-spacing = em x size`). */
export interface ResolvedType {
  family: string;
  fontKey: string;
  size: number;
  weight: number;
  trackingPx: number;
  lineHeightPx: number;
}

export function resolveType(theme: Theme, name: string, scale = 1): ResolvedType {
  const t = theme.tokens.type[name];
  if (!t) throw new ThemeError("THEME_REF", `Unknown type token "${name}".`);
  const family = theme.tokens.font[t.font];
  if (!family) throw new ThemeError("THEME_REF", `Type "${name}" uses unknown font "${t.font}".`);
  const size = t.size * scale;
  const lh = t.lineHeight ?? 1.2;
  return {
    family,
    fontKey: t.font,
    size,
    weight: t.weight ?? 400,
    trackingPx: (t.tracking ?? 0) * size,
    lineHeightPx: t.lineHeightUnit === "px" ? lh * scale : lh * size,
  };
}

/** A component with its `extends` chain applied (`question` extends `card`). The child's keys win. */
export function resolveComponent(theme: Theme, name: string): Record<string, unknown> {
  const chain: string[] = [];
  let cur: string | undefined = name;
  while (cur) {
    if (chain.includes(cur)) throw new ThemeError("THEME_EXTENDS", `Component "${cur}" extends itself.`);
    chain.push(cur);
    const c: Record<string, unknown> | undefined = (theme.components as Record<string, Record<string, unknown>>)[cur];
    if (!c) throw new ThemeError("THEME_REF", `Unknown component "${cur}".`);
    cur = typeof c.extends === "string" ? c.extends : undefined;
  }
  return chain.reduceRight<Record<string, unknown>>((acc, n) => {
    const { extends: _e, ...rest } = (theme.components as Record<string, Record<string, unknown>>)[n];
    return mergeThemes(acc, rest);
  }, {});
}

export type { Json };
