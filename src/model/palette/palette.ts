// The colour palette standard (Phase 68). A palette is one JSON file that says which colours a slide may use and what each one means:
// the page and card surfaces, the text greys, the lines, and six named tones (amber, indigo, purple, green, pink, grey) with the role each
// stands for. Every palette defines the same tone and role names, so a slide spec written for one palette works with any other.
// The diagram kit takes its colours from the palette; custom and scene slides write `$tone.indigo`-style tokens that `dp` resolves.
import { z } from "zod";

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour is #rrggbb");
const Name = z.string().regex(/^[a-z][a-z0-9-]{0,23}$/, "lower-case letters, digits and -");

/** The tone names every palette defines, so specs are portable between palettes. */
export const REQUIRED_TONES = ["amber", "indigo", "purple", "green", "pink", "grey"] as const;
/** The role names every palette defines. A role is the meaning ("new", "service"); the palette decides which tone shows it. */
export const REQUIRED_ROLES = ["new", "people", "logic", "service", "record", "context"] as const;

export const PaletteSchema = z.object({
  id: Name,
  name: z.string().min(1).max(60),
  version: z.number().int().min(1),
  mode: z.enum(["dark", "light"]),
  description: z.string().max(400).default(""),
  surface: z.object({ bg: Hex, glowA: Hex, glowB: Hex, card: Hex, cardStroke: Hex }),
  text: z.object({ title: Hex, ink: Hex, sub: Hex, muted: Hex, chipInk: Hex }),
  line: z.object({ flow: Hex, chipStroke: Hex, accent: Hex }),
  /** The tone the kit uses for an accent outline and a hub's default. */
  accentTone: Name,
  tones: z.record(Name, z.object({ hex: Hex, use: z.string().min(1).max(200) })),
  roles: z.record(Name, z.object({ tone: Name, accent: z.boolean().optional(), meaning: z.string().min(1).max(240) })),
}).superRefine((p, ctx) => {
  for (const t of REQUIRED_TONES) if (!p.tones[t]) ctx.addIssue({ code: "custom", path: ["tones", t], message: `every palette defines the tone "${t}"` });
  for (const r of REQUIRED_ROLES) if (!p.roles[r]) ctx.addIssue({ code: "custom", path: ["roles", r], message: `every palette defines the role "${r}"` });
  if (!p.tones[p.accentTone]) ctx.addIssue({ code: "custom", path: ["accentTone"], message: `no tone "${p.accentTone}"` });
  for (const [r, v] of Object.entries(p.roles)) if (!p.tones[v.tone]) ctx.addIssue({ code: "custom", path: ["roles", r, "tone"], message: `no tone "${v.tone}"` });
});
export type Palette = z.infer<typeof PaletteSchema>;

/** A palette file, checked. The error names the first problems in plain words. */
export function parsePalette(raw: unknown, where = "palette"): Palette {
  const r = PaletteSchema.safeParse(raw);
  if (r.success) return r.data;
  throw new Error(`${where}: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join(".") || "(file)"}: ${i.message}`).join("; ")}`);
}

const upper = (s: string) => s.toUpperCase();

/** Every colour of a palette, upper-case, with where it came from (`tone.amber`, `text.ink`, ...). */
export function paletteTokens(p: Palette): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.surface)) out[`surface.${k}`] = upper(v);
  for (const [k, v] of Object.entries(p.text)) out[`text.${k}`] = upper(v);
  for (const [k, v] of Object.entries(p.line)) out[`line.${k}`] = upper(v);
  for (const [k, v] of Object.entries(p.tones)) out[`tone.${k}`] = upper(v.hex);
  for (const [k, v] of Object.entries(p.roles)) out[`role.${k}`] = upper(p.tones[v.tone]!.hex);
  return out;
}

/** The set of colours (upper-case) a slide on this palette may use. */
export const paletteHexes = (p: Palette): Set<string> => new Set(Object.values(paletteTokens(p)));

/** `$tone.indigo` to its colour. Throws, naming the tokens that exist, when there is no such token. */
export function resolveToken(token: string, p: Palette): string {
  const hex = paletteTokens(p)[token.replace(/^\$/, "")];
  if (!hex) throw new Error(`No colour token "${token}" in palette "${p.id}". Tokens: ${Object.keys(paletteTokens(p)).map((t) => `$${t}`).join(", ")}.`);
  return hex;
}

const TOKEN = /^\$[a-z]+\.[A-Za-z0-9-]+$/;
/** `value` with every string that is a colour token (`$tone.indigo`, `$text.ink`, `$role.new`) replaced by its colour, at any depth. */
export function resolveTokens<T>(value: T, p: Palette): T {
  if (typeof value === "string") return (TOKEN.test(value) ? resolveToken(value, p) : value) as T;
  if (Array.isArray(value)) return value.map((v) => resolveTokens(v, p)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveTokens(v, p)])) as T;
  return value;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** The colours a slide's props and effects use (`color`, `fill`, `stroke`, at any depth), upper-case, with the prop or effect that uses each. */
export function colorsUsed(meta: { props?: unknown[]; groups?: { effects?: unknown[] }[] }): { hex: string; where: string }[] {
  const out: { hex: string; where: string }[] = [];
  const walk = (v: unknown, where: string) => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, where));
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === "string" && HEX.test(x) && (k === "color" || k === "fill" || k === "stroke")) out.push({ hex: upper(x), where });
      else walk(x, where);
    }
  };
  for (const p of meta.props ?? []) walk(p, `prop "${(p as { id?: string }).id ?? "?"}"`);
  for (const g of meta.groups ?? []) for (const e of g.effects ?? []) walk(e, `an effect on step "${(g as { name?: string }).name ?? "?"}"`);
  return out;
}

/** What the kit takes from a palette: the colours, the tones, the roles and the edge colours. */
export function paletteToKit(p: Palette) {
  return {
    colors: {
      bg: p.surface.bg, glowA: p.surface.glowA, glowB: p.surface.glowB,
      title: p.text.title, ink: p.text.ink, sub: p.text.sub, muted: p.text.muted,
      card: p.surface.card, cardStroke: p.surface.cardStroke, chipStroke: p.line.chipStroke, chipInk: p.text.chipInk,
      line: p.line.flow, accent: p.tones[p.accentTone]!.hex, accentLine: p.line.accent,
    },
    tones: Object.fromEntries(Object.entries(p.tones).map(([k, v]) => [k, v.hex])) as Record<string, string>,
    roles: Object.fromEntries(Object.entries(p.roles).map(([k, v]) => [k, { tone: v.tone, ...(v.accent ? { accent: true } : {}) }])) as Record<string, { tone: string; accent?: boolean }>,
    edges: { flow: { color: p.line.flow }, accent: { color: p.line.accent }, feedback: { color: p.line.flow } },
  };
}

/** A readable summary, for `dp palettes`. */
export function describePalette(p: Palette): string {
  const lines = [`${p.id} (${p.name}, ${p.mode}): ${p.description}`];
  lines.push(`  surface: ${Object.entries(p.surface).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  lines.push(`  text:    ${Object.entries(p.text).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  lines.push(`  line:    ${Object.entries(p.line).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  lines.push("  tones:");
  for (const [k, v] of Object.entries(p.tones)) lines.push(`    $tone.${k} ${v.hex}  ${v.use}`);
  lines.push("  roles (use a role, not a tone, when you can):");
  for (const [k, v] of Object.entries(p.roles)) lines.push(`    ${k} = ${v.tone}${v.accent ? " + accent outline" : ""}  ${v.meaning}`);
  return lines.join("\n");
}
