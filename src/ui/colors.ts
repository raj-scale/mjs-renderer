import { GROUP_PALETTE, type Group } from "../model/presentation";

/** A group's color. Falls back to its position only for groups that have none (not expected after loading). */
export const colorOf = (g: Group, index: number) => g.color ?? GROUP_PALETTE[index % GROUP_PALETTE.length];

// ---- readable text colors ----

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = ([r, g, b]: [number, number, number]) => `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const channel = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const luminance = (c: [number, number, number]) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);

/** WCAG contrast ratio of a #rrggbb color against white, from 1 to 21. */
export const contrastOnWhite = (color: string) => 1.05 / (luminance(rgb(color)) + 0.05);

/**
 * The group's color, darkened just enough to be read as text on a white background (WCAG AA, 4.5:1).
 * A color that is already dark enough is returned unchanged, so the hue stays recognisable.
 */
export function readableOnWhite(color: string, target = 4.5): string {
  let c = rgb(color);
  for (let i = 0; i < 40 && contrastOnWhite(hex(c)) < target; i++) c = [c[0] * 0.93, c[1] * 0.93, c[2] * 0.93];
  return hex(c);
}
