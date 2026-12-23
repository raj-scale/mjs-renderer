/**
 * The small subset of YAML the app's own files use (shared image folders, templates): nested maps with two-space indents, text that is
 * quoted (`"..."` as JSON, or `'...'`) or plain, lists written `[a, b]` or as `- a` lines, and `#` comments. No anchors, no multi-line
 * scalars, no lists of maps. Maps keep the order they were written in.
 */
export type YamlNode = string | string[] | { [k: string]: YamlNode };
export type YamlMap = { [k: string]: YamlNode };
interface Line { indent: number; text: string }

export function unquote(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      const x = JSON.parse(v);
      if (typeof x === "string") return x;
    } catch { /* plain text after all */ }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

/** Cuts a ` # comment` off plain text; text in quotes keeps any `#`. */
function stripComment(v: string): string {
  if (/^\s*["']/.test(v)) {
    const m = /^\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/.exec(v);
    return m ? m[1]! : v;
  }
  const i = v.search(/\s#/);
  return i < 0 ? v : v.slice(0, i);
}

function splitKey(text: string): [string, string] | null {
  const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s:#"'][^:]*?)\s*:(?:\s+(.*))?$/.exec(text);
  return m ? [unquote(m[1]!), m[2] ?? ""] : null;
}

/** The items of `[a, "b, c", d]`, quotes respected. */
export function flowItems(t: string): string[] {
  const inner = t.trim().replace(/^\[/, "").replace(/\]$/, "");
  const out: string[] = [];
  let cur = "", quote = "";
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (quote) {
      cur += c;
      if (c === "\\" && quote === '"') cur += inner[++i] ?? "";
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") { quote = c; cur += c; }
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  if (cur.trim() !== "" || out.length) out.push(cur);
  return out.map(unquote).filter((x, i, all) => x !== "" || i < all.length - 1);
}

function scalarOrList(v: string): string | string[] {
  const t = stripComment(v).trim();
  if (t.startsWith("[") && t.endsWith("]")) return flowItems(t);
  return unquote(t);
}

function block(lines: Line[], from: number, indent: number): [YamlNode, number] {
  if (lines[from]?.text.startsWith("- ") || lines[from]?.text === "-") {
    const items: string[] = [];
    let i = from;
    while (i < lines.length && lines[i]!.indent === indent && lines[i]!.text.startsWith("-")) items.push(unquote(stripComment(lines[i++]!.text.slice(1))));
    return [items, i];
  }
  const out: YamlMap = Object.create(null);
  let i = from;
  while (i < lines.length && lines[i]!.indent === indent) {
    const kv = splitKey(lines[i]!.text);
    i++;
    if (!kv) continue;
    const [key, rest] = kv;
    if (stripComment(rest).trim() === "" && i < lines.length && lines[i]!.indent > indent) {
      const [child, next] = block(lines, i, lines[i]!.indent);
      out[key] = child;
      i = next;
    } else {
      out[key] = scalarOrList(rest);
    }
  }
  while (i < lines.length && lines[i]!.indent > indent) i++; // stray deeper lines are skipped
  return [out, i];
}

export function parseYaml(text: string): YamlMap {
  const lines: Line[] = [];
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!raw.trim() || raw.trimStart().startsWith("#")) continue;
    lines.push({ indent: /^ */.exec(raw)![0].length, text: raw.trim() });
  }
  if (lines.length === 0) return Object.create(null);
  const [node] = block(lines, 0, lines[0]!.indent);
  return typeof node === "object" && !Array.isArray(node) ? node : Object.create(null);
}

export const asString = (n: YamlNode | undefined) => (typeof n === "string" ? n : "");
export const asMap = (n: YamlNode | undefined): YamlMap => (n && typeof n === "object" && !Array.isArray(n) ? n : Object.create(null));
export const asList = (n: YamlNode | undefined): string[] => (Array.isArray(n) ? n : typeof n === "string" && n !== "" ? flowItems(n) : []);

// ---- writing ----

/** A value as YAML text: strings quoted (JSON, so `\n` stays an escape), numbers and booleans plain, lists as `[a, b]`. */
export function scalarText(v: string | number | boolean | readonly (string | number)[]): string {
  if (Array.isArray(v)) return `[${v.map((x) => (typeof x === "number" ? String(x) : JSON.stringify(x))).join(", ")}]`;
  return typeof v === "string" ? JSON.stringify(v) : String(v);
}

export type Emittable = string | number | boolean | readonly (string | number)[] | { [k: string]: Emittable | undefined };

/** Maps as indented YAML; keys are always quoted so any name is safe, and `undefined` values are left out. */
export function emitMap(m: { [k: string]: Emittable | undefined }, indent = 0): string {
  const pad = " ".repeat(indent);
  let out = "";
  for (const [k, v] of Object.entries(m)) {
    if (v === undefined) continue;
    if (typeof v === "object" && !Array.isArray(v)) {
      const inner = emitMap(v as { [k: string]: Emittable | undefined }, indent + 2);
      out += inner ? `${pad}${JSON.stringify(k)}:\n${inner}` : `${pad}${JSON.stringify(k)}: {}\n`;
    } else out += `${pad}${JSON.stringify(k)}: ${scalarText(v as string | number | boolean | readonly (string | number)[])}\n`;
  }
  return out;
}
