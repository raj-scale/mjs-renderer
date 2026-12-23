// The themes that ship with the app (Phase 50.2). A project's own themes extend these by name.
import { loadTheme, type LoadedTheme, type RawTheme } from "../theme";
import darkLime from "./modern-dark-lime.theme.json";
import lightMinimal from "./light-minimal.theme.json";
import polishedLight from "./polished-light.theme.json";
import darkGroups from "./dark-groups.theme.json";
import brandExample from "./brand-example.theme.json";

export const BUNDLED_THEMES: Readonly<Record<string, RawTheme>> = {
  "modern-dark-lime": darkLime as RawTheme,
  "light-minimal": lightMinimal as RawTheme,
  "brand-example": brandExample as RawTheme,
  "polished-light": polishedLight as RawTheme,
  "dark-groups": darkGroups as RawTheme,
};

export const DEFAULT_THEME = "modern-dark-lime";

export const bundledThemeNames = (): string[] => Object.keys(BUNDLED_THEMES);

/** `extra` are the project's own themes by name; a bundled theme wins a name clash so a base never changes under a copy. */
export function lookupTheme(name: string, extra: Readonly<Record<string, RawTheme>> = {}): RawTheme | undefined {
  return BUNDLED_THEMES[name] ?? extra[name];
}

export function loadBundledTheme(name: string): LoadedTheme {
  const raw = BUNDLED_THEMES[name];
  if (!raw) throw new Error(`Unknown theme "${name}". Bundled: ${bundledThemeNames().join(", ")}.`);
  return loadTheme(raw, (n) => lookupTheme(n));
}
