import { createContext, useContext } from "react";
import type { Theme } from "../model/style/theme";

/**
 * The diagram style each slide on this screen is drawn with (Phase 50.7), by slide name. The control screen works it out from the
 * presentation's and the slide's settings; the presentation window gets it in the snapshot. Anything that draws a slide (the page
 * thumbnail, the flow map) asks here, so it needs no extra props.
 */
export type ThemeFor = (slideName: string) => Theme | null;

export const SlideThemes = createContext<ThemeFor>(() => null);
export const useSlideThemeFor = (): ThemeFor => useContext(SlideThemes);

/** A lookup from what travels in a snapshot: resolved style names by lower-case slide name, and the themes by style name. */
export function themeLookup(styleNames: Readonly<Record<string, string>> | undefined, themes: Readonly<Record<string, Theme>> | undefined): ThemeFor {
  return (slide) => {
    const name = styleNames?.[slide.toLowerCase()];
    return (name !== undefined && themes?.[name]) || null;
  };
}
