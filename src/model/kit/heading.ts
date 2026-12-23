// The title for a Mermaid slide (Phase 57): a serif headline above the diagram, always visible (a prop no group owns), so the slide opens with
// its title and then builds step by step. Kit diagram slides get their title from their template instead (`frame.ts`).
import type { Meta } from "../presentation";

export const TITLE_PROP_ID = "title";
export const TITLE_COLORS = { light: "#1b2440", dark: "#f6efe2" };

/** Where the title sits, in diagram units: left edge of the diagram, one headline above its top (the view includes props, so it makes room). */
export const TITLE_FRAME = { x: 0, y: -90, fontSize: 44 };

/** True for a style name that paints a dark background. */
export const isDarkStyle = (name: string | undefined) => !!name && /dark/i.test(name);

/** Adds (or replaces) the title prop of a slide; its colour is light on a dark style and dark on a light one. */
export function withTitle(meta: Meta, title: string, opts: { color?: string; dark?: boolean; at?: { x: number; y: number } } = {}): Meta {
  const text = title.trim();
  if (!text || text.length > 80) throw new Error("The title must be 1 to 80 characters.");
  const color = opts.color ?? (opts.dark ? TITLE_COLORS.dark : TITLE_COLORS.light);
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error(`The color must look like #1b2440, got "${color}".`);
  const prop = { id: TITLE_PROP_ID, kind: "text" as const, text, ...TITLE_FRAME, ...(opts.at ?? {}), color, bold: true, font: "serif" as const };
  return { ...meta, props: [prop, ...(meta.props ?? []).filter((p) => p.id !== TITLE_PROP_ID)] };
}
