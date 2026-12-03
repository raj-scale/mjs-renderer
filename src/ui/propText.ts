import type { Prop } from "../model/effects";

/** How the screens name a prop: a text's first words, an image's description or file, a drawing's description or "Drawing". */
export function propName(p: Prop, max = 24): string {
  if (p.kind === "text") return p.text.split("\n")[0].slice(0, max) || "(empty)";
  if (p.kind === "image") return p.alt || p.asset;
  if (p.hand) return p.hand.text.split("\n")[0].slice(0, max) || "(empty)";
  return p.alt || "Drawing";
}

export const propKindWord = (p: Prop) => (p.kind === "text" ? "Text" : p.kind === "image" ? "Image" : p.hand ? "Handwriting" : "Drawing");
