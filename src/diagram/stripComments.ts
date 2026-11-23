/**
 * Removes `# ...` annotations (not valid Mermaid) before rendering.
 * A `#` starts a comment only when it is at line start or follows whitespace,
 * and is outside double quotes and outside (), [], {} brackets, and is not an
 * entity code such as `#quot;` or `#35;`. Colors like `fill:#f9f` are untouched
 * because `#` there follows a colon.
 */
export function stripComments(src: string): string {
  return src.split("\n").map(stripLine).join("\n");
}

function stripLine(line: string): string {
  let inQuote = false;
  let depth = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (inQuote) continue;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
    else if (c === "#" && depth === 0 && (i === 0 || /\s/.test(line[i - 1])) && !/^#\w+;/.test(line.slice(i))) {
      return line.slice(0, i).replace(/\s+$/, "");
    }
  }
  return line;
}

/** Parses `# group-N` hints into a map of group label to the source line numbers (0-based) carrying it. */
export function groupHints(src: string): Map<string, number[]> {
  const out = new Map<string, number[]>();
  src.split("\n").forEach((line, i) => {
    const stripped = stripLine(line);
    if (stripped.length === line.length) return;
    const m = /^#\s*(\S+)/.exec(line.slice(stripped.length).trimStart());
    if (m) out.set(m[1], [...(out.get(m[1]) ?? []), i]);
  });
  return out;
}
