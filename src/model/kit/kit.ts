// The diagram kit (Phase 57): everything that decides how a diagram slide looks, as data. The AI describes a diagram (nodes, edges,
// steps) and `buildDiagram` draws it from the kit, so every slide looks alike. A project can carry its own kit (`diagram-kit/kit.json`
// and `diagram-kit/icons/*.svg`); it is merged over the default, so it only has to name what it changes.
import { DEFAULT_ICONS } from "./icons";
import { BUNDLED_PALETTES, DEFAULT_PALETTE, paletteToKit, type Palette } from "../palette";

// The colours, tones, roles and edge colours come from the default palette (`src/model/palette/palettes/night.palette.json`), so there is one place to change them.
const NIGHT = paletteToKit(BUNDLED_PALETTES[DEFAULT_PALETTE]!);

export interface Kit {
  version: number;
  fonts: { sans: string; serif: string; mono: string };
  colors: {
    bg: string; glowA: string; glowB: string;
    title: string; ink: string; sub: string; muted: string;
    card: string; cardStroke: string; chipStroke: string; chipInk: string;
    line: string; accent: string; accentLine: string;
  };
  /** Tone name to colour: the colour of a node's icon, label and badge. */
  tones: Record<string, string>;
  /** Role name to the tone that shows it (`new` is amber with an accent outline): a spec can say what a node means and let the palette pick the colour. */
  roles: Record<string, { tone: string; accent?: boolean }>;
  layout: { margin: number; headerBottom: number; rowHeight: number; columnGap: number; lane: number; footer: number };
  header: { eyebrowSize: number; titleSize: number };
  sizes: {
    card: { h: number; minW: number; radius: number; badge: number; eyebrow: number; title: number; sub: number };
    accent: { h: number; minW: number };
    hub: { w: number; radius: number; badge: number; title: number; chipW: number; chipH: number };
  };
  edges: Record<string, { color: string; width: number; dash?: number[] }>;
}

export const DEFAULT_KIT: Kit = {
  version: 1,
  fonts: {
    sans: "Inter, 'Helvetica Neue', Arial, sans-serif",
    serif: "'Source Serif 4', 'Iowan Old Style', Georgia, serif",
    mono: "'JetBrains Mono', Menlo, Consolas, monospace",
  },
  colors: NIGHT.colors,
  tones: NIGHT.tones,
  roles: NIGHT.roles,
  layout: { margin: 62, headerBottom: 160, rowHeight: 77, columnGap: 64, lane: 52, footer: 62 },
  header: { eyebrowSize: 15, titleSize: 60 },
  sizes: {
    card: { h: 63, minW: 216, radius: 10, badge: 42, eyebrow: 10, title: 15.5, sub: 12 },
    accent: { h: 73, minW: 226 },
    hub: { w: 217, radius: 14, badge: 56, title: 36, chipW: 83, chipH: 20 },
  },
  edges: {
    flow: { ...NIGHT.edges.flow, width: 2.5 },
    accent: { ...NIGHT.edges.accent, width: 4 },
    feedback: { ...NIGHT.edges.feedback, width: 2.5, dash: [9, 7] },
  },
};

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** `over` laid on `base`, key by key; arrays and scalars in `over` replace. */
export function mergeKit<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : (over as T));
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? mergeKit((base as Json)[k], v) : v;
  return out as T;
}

export interface LoadedKit { kit: Kit; icons: Record<string, string> }

/**
 * The default kit, with a palette's colours laid over it (when one is given) and then a project's changes (`kit.json`, already parsed)
 * and extra icons (name to inner markup).
 */
export function loadKit(projectKit?: unknown, projectIcons: Record<string, string> = {}, palette?: Palette): LoadedKit {
  const base = palette ? mergeKit(DEFAULT_KIT, paletteToKit(palette)) : DEFAULT_KIT;
  return { kit: mergeKit(base, projectKit), icons: { ...DEFAULT_ICONS, ...projectIcons } };
}
