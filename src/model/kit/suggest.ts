// Suggestions for the diagram kit (Phase 57.4). When an AI needs something the kit lacks (an icon, a colour, an edge type, a whole new
// feature) it files a suggestion; it never edits the kit. A person accepts or declines it. Accepting turns it into project files
// (`planAccept`); declining is remembered, so the same thing is not suggested again. Pure: the caller does the file reading and writing.
import { z } from "zod";
import { mergeKit, type Kit } from "./kit";
import { parseIconSvg } from "./icons";

const Name = z.string().regex(/^[a-z][a-z0-9-]{0,23}$/, "a name is lowercase letters, digits and -, starting with a letter (up to 24)");
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour is #rrggbb");
const Base = {
  id: z.string(),
  reason: z.string().min(3, "say why it is needed").max(300),
  status: z.enum(["pending", "accepted", "declined"]),
  createdAt: z.string(),
  /** The slide that needed it, for the person reviewing. */
  slide: z.string().max(120).optional(),
  decidedAt: z.string().optional(),
  /** Why it was declined (or a remark on accepting), so the AI can learn from it. */
  note: z.string().max(300).optional(),
};

export const SuggestionSchema = z.discriminatedUnion("type", [
  z.object({ ...Base, type: z.literal("icon"), name: Name, svg: z.string().max(6000) }),
  z.object({ ...Base, type: z.literal("tone"), name: Name, color: Hex }),
  z.object({ ...Base, type: z.literal("edge-type"), name: Name, color: Hex, width: z.number().min(1).max(8), dash: z.array(z.number().min(1).max(40)).max(4).optional() }),
  /** Something the kit cannot express with data (a new node kind or layout pattern): a request for a developer. */
  z.object({ ...Base, type: z.literal("feature"), name: Name, description: z.string().min(10).max(600) }),
]);
export type Suggestion = z.infer<typeof SuggestionSchema>;

/** What an AI gives `suggest`: a suggestion without the bookkeeping. */
export const NewSuggestionSchema = z.discriminatedUnion("type", [
  SuggestionSchema.options[0].omit({ id: true, status: true, createdAt: true, decidedAt: true, note: true }),
  SuggestionSchema.options[1].omit({ id: true, status: true, createdAt: true, decidedAt: true, note: true }),
  SuggestionSchema.options[2].omit({ id: true, status: true, createdAt: true, decidedAt: true, note: true }),
  SuggestionSchema.options[3].omit({ id: true, status: true, createdAt: true, decidedAt: true, note: true }),
]);
export type NewSuggestion = z.infer<typeof NewSuggestionSchema>;

export const suggestionId = (s: { type: string; name: string }) => `${s.type}-${s.name}`;

/**
 * Why a new suggestion should not be filed, or null if it may be: the kit already has it, or the same thing is already waiting, was
 * declined (do not ask again), or was accepted.
 */
export function checkNew(s: NewSuggestion, kit: Kit, icons: Record<string, string>, existing: readonly Suggestion[]): string | null {
  const id = suggestionId(s);
  const prior = existing.find((e) => e.id === id);
  if (prior?.status === "pending") return `"${id}" is already waiting for a decision.`;
  if (prior?.status === "declined") return `"${id}" was declined${prior.note ? ` ("${prior.note}")` : ""}. Do not suggest it again; use what the kit has.`;
  if (s.type === "icon") {
    if (icons[s.name]) return `The kit already has an icon "${s.name}".`;
    if (!parseIconSvg(s.svg)) return "The icon must be an <svg viewBox=\"0 0 24 24\"> of plain shapes only (path, circle, ellipse, rect, line, polyline, polygon, g): no text, styles, links or scripts.";
  }
  if (s.type === "tone" && kit.tones[s.name]) return `The kit already has a tone "${s.name}".`;
  if (s.type === "edge-type" && kit.edges[s.name]) return `The kit already has an edge type "${s.name}".`;
  return null;
}

/** The suggestion as stored, once `checkNew` has allowed it. */
export function makeSuggestion(s: NewSuggestion, now: Date): Suggestion {
  return SuggestionSchema.parse({ ...s, id: suggestionId(s), status: "pending", createdAt: now.toISOString() });
}

export interface FileWrite { path: string; content: string }

/**
 * The files to write when a suggestion is accepted, as paths inside `diagram-kit/`. `kitJson` is the project's current `kit.json`
 * (undefined when it has none). A feature writes nothing: it is a request, and accepting it only records that someone will build it.
 */
export function planAccept(s: Suggestion, kitJson: unknown): FileWrite[] {
  const patch = (p: unknown): FileWrite => ({ path: "kit.json", content: JSON.stringify(mergeKit(kitJson ?? {}, p), null, 2) + "\n" });
  switch (s.type) {
    case "icon": {
      const inner = parseIconSvg(s.svg);
      if (!inner) throw new Error(`The icon "${s.name}" is not plain shapes, so it cannot be accepted.`);
      return [{ path: `icons/${s.name}.svg`, content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>\n` }];
    }
    case "tone": return [patch({ tones: { [s.name]: s.color } })];
    case "edge-type": return [patch({ edges: { [s.name]: { color: s.color, width: s.width, ...(s.dash ? { dash: s.dash } : {}) } } })];
    case "feature": return [];
  }
}

export function decide(s: Suggestion, status: "accepted" | "declined", now: Date, note?: string): Suggestion {
  if (s.status !== "pending") throw new Error(`"${s.id}" was already ${s.status}.`);
  return { ...s, status, decidedAt: now.toISOString(), ...(note ? { note: note.slice(0, 300) } : {}) };
}

/** One line per suggestion, for a list. */
export const describeSuggestion = (s: Suggestion): string =>
  `${s.status.padEnd(8)} ${s.id}  ${s.type === "tone" ? s.color : s.type === "edge-type" ? `${s.color} ${s.width}px${s.dash ? " dashed" : ""}` : s.type === "feature" ? s.description : "icon"}  - ${s.reason}`;
