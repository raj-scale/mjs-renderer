// The palettes that ship with the app. A project adds its own as `palettes/<id>.palette.json`; a project palette cannot reuse a shipped id.
// To add a shipped palette: drop `<id>.palette.json` in `palettes/`, import it here, and add it to `BUNDLED_PALETTES`. `tests/palette.test.ts` checks it.
import { parsePalette, type Palette } from "./palette";
import night from "./palettes/night.palette.json";
import daylight from "./palettes/daylight.palette.json";

export * from "./palette";

export const BUNDLED_PALETTES: Readonly<Record<string, Palette>> = Object.fromEntries(
  [night, daylight].map((raw) => { const p = parsePalette(raw, `${(raw as { id: string }).id}.palette.json`); return [p.id, p]; }),
);
export const DEFAULT_PALETTE = "night";
export const bundledPaletteNames = (): string[] => Object.keys(BUNDLED_PALETTES);

/** A palette by id: a shipped one, else one of the project's (`extra`, by id). */
export function lookupPalette(id: string, extra: Readonly<Record<string, Palette>> = {}): Palette {
  const p = BUNDLED_PALETTES[id] ?? extra[id];
  if (!p) throw new Error(`No palette "${id}". Palettes: ${[...bundledPaletteNames(), ...Object.keys(extra)].join(", ")}.`);
  return p;
}
