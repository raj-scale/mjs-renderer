// Phase 72: the rich text of a story is stored as inline Markdown (`**bold**`, `*italic*`, `` `code` ``) and edited as HTML in a contenteditable.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Inline Markdown as the HTML the editor shows. Everything else is escaped. */
export function mdToHtml(md: string): string {
  return md.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part) => {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return `<code>${esc(part.slice(1, -1))}</code>`;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return `<b>${esc(part.slice(2, -2))}</b>`;
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return `<i>${esc(part.slice(1, -1))}</i>`;
    return esc(part).replace(/\n/g, "<br>");
  }).join("");
}

/** The editor's HTML as inline Markdown. Blocks (`div`, `p`) become line breaks; anything it does not know is just its text. */
export function htmlToMd(root: Node): string {
  const walk = (n: Node, out: string[]) => {
    if (n.nodeType === 3) { out.push((n.nodeValue ?? "").replace(/ /g, " ")); return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement, tag = el.tagName.toLowerCase();
    if (tag === "br") { out.push("\n"); return; }
    const wrap = tag === "b" || tag === "strong" ? "**" : tag === "i" || tag === "em" ? "*" : tag === "code" ? "`" : "";
    const block = tag === "div" || tag === "p";
    if (block && out.length && !/\n$/.test(out.join(""))) out.push("\n");
    out.push(wrap);
    el.childNodes.forEach((c) => walk(c, out));
    out.push(wrap);
  };
  const out: string[] = [];
  root.childNodes.forEach((c) => walk(c, out));
  return out.join("").replace(/\*\*\*\*|``/g, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}
