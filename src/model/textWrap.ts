/** Breaks text into lines no wider than `maxWidth`, at spaces (a word wider than the box gets its own line). Paragraphs (`\n`) are kept. Pure: the caller measures. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (para.trim() === "") { out.push(""); continue; }
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** A width estimate for text when nothing can measure it (the average glyph is a little over half the font size wide). */
export const estimateWidth = (s: string, fontSize: number, bold = false) => s.length * fontSize * (bold ? 0.6 : 0.55);

/** The lines a text prop is drawn in: wrapped to its width when it has one, otherwise one per paragraph. */
export function linesOf(p: { text: string; fontSize: number; bold?: boolean; w?: number }, measure: (s: string) => number = (s) => estimateWidth(s, p.fontSize, p.bold)): string[] {
  return p.w ? wrapText(p.text, p.w, measure) : p.text.split("\n");
}
