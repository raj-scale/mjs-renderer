export type JsonTokenKind = "key" | "string" | "number" | "boolean" | "null" | "punct" | "space";

export interface JsonToken {
  kind: JsonTokenKind;
  text: string;
}

// A string (with escapes) and whether a colon follows it (then it is an object key), a literal, a number, or punctuation.
// Anything else (whitespace and line breaks) is passed through, so the tokens always add up to the original text.
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false)\b|\b(null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}[\],:])|(\s+)/g;

/**
 * Splits JSON text (as printed by `JSON.stringify(value, null, 2)`) into colourable tokens.
 * Concatenating the tokens' text gives back the input exactly, so nothing is lost or reordered.
 */
export function tokenizeJson(text: string): JsonToken[] {
  const out: JsonToken[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index!;
    if (at > last) out.push({ kind: "punct", text: text.slice(last, at) }); // anything unexpected, kept as-is
    if (m[1] !== undefined) {
      if (m[2] !== undefined) {
        out.push({ kind: "key", text: m[1] });
        out.push({ kind: "punct", text: m[2] }); // the colon (and any space before it)
      } else out.push({ kind: "string", text: m[1] });
    } else if (m[3] !== undefined) out.push({ kind: "boolean", text: m[3] });
    else if (m[4] !== undefined) out.push({ kind: "null", text: m[4] });
    else if (m[5] !== undefined) out.push({ kind: "number", text: m[5] });
    else if (m[6] !== undefined) out.push({ kind: "punct", text: m[6] });
    else out.push({ kind: "space", text: m[7]! });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ kind: "punct", text: text.slice(last) });
  return out;
}
