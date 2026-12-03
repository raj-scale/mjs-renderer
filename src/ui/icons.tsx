import type { ReactNode } from "react";

/** A small set of outline icons in the Fluent style, drawn here (24x24 grid, 1.6 stroke). No third-party assets. */
const PATHS: Record<string, ReactNode> = {
  group: <><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /><path d="M10.5 7h3a2 2 0 0 1 2 2v4.5" /></>,
  newGroup: <><rect x="4" y="5" width="12" height="12" rx="1.5" /><path d="M19 3v6M16 6h6" /></>,
  props: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 9h8M8 13h5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  text: <><path d="M5 6V4h14v2M12 4v16M9 20h6" /></>,
  pen: <><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z" /><path d="M14.5 6.5l3 3" /></>,
  handwriting: <><path d="M3 17c2-6 3-9 5-9s1 6 3 6 2-4 4-4 1.5 4 3 4c1 0 2-1 3-2" /><path d="M3 20.5h18" /></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M4 18l5-5 4 4 3-3 4 4" /></>,
  select: <><path d="M5 4l13 7-6 1.5L9.5 19z" /></>,
  swap: <><path d="M4 8h14l-3-3M20 16H6l3 3" /></>,
  play: <><path d="M7 4.5v15l12-7.5z" /></>,
  save: <><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></>,
  code: <><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></>,
  braces: <><path d="M9 4C6.5 4 7 7 7 9s-1 3-3 3c2 0 3 1 3 3s-.5 5 2 5M15 4c2.5 0 2 3 2 5s1 3 3 3c-2 0-3 1-3 3s.5 5-2 5" /></>,
  sparkle: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  warn: <><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.1" /></>,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
