import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_FLY_SECONDS, identity, narrationGroup, stageAt, thumbnailFor, totalSteps, transitionBetween, type Stage } from "../model/flow";
import type { Presentation } from "../model/presentation";
import type { PageSnapshot } from "../sync/channel";

export type PagesByName = Readonly<Record<string, PageSnapshot>>;

/** What is on stage at a flat position (Phase 41): the presentation to draw, its images, and the step inside it. */
export interface Effective {
  stage: Stage;
  presentation: Presentation;
  assets: Record<string, Blob> | undefined;
  /** The step inside `presentation`. */
  step: number;
  /** The last flat position. */
  total: number;
  /** Group whose narration to show. */
  narration: ReturnType<typeof narrationGroup>;
}

export const countsOf = (pages: PagesByName | undefined): Record<string, number> =>
  Object.fromEntries(Object.entries(pages ?? {}).map(([n, p]) => [n, p.presentation.meta.groups.length]));

/** The pure part of the flow player, used by both screens. A page that is not available shows the host at its start. */
export function effectiveAt(host: Presentation, hostAssets: Record<string, Blob> | undefined, pages: PagesByName | undefined, pos: number): Effective {
  const counts = countsOf(pages);
  const stage = stageAt(host.meta, counts, pos);
  const page = stage.kind === "page" ? pages?.[stage.name] ?? Object.entries(pages ?? {}).find(([n]) => n.toLowerCase() === stage.name.toLowerCase())?.[1] : undefined;
  const base = { stage, total: totalSteps(host.meta, counts), narration: narrationGroup(host.meta, page?.presentation.meta, stage) };
  if (stage.kind === "page" && page) return { ...base, presentation: page.presentation, assets: page.assets, step: stage.step };
  return { ...base, presentation: host, assets: hostAssets, step: stage.kind === "host" ? stage.step : 0 };
}

/** The thumbnail at a flat position (Phase 42): what the previous page showed when it was left, and where it goes. Null when there is none. */
export function thumbnailAt(host: Presentation, hostAssets: Record<string, Blob> | undefined, pages: PagesByName | undefined, pos: number) {
  const t = thumbnailFor(host.meta, countsOf(pages), pos);
  return t ? { ...t, eff: effectiveAt(host, hostAssets, pages, t.pos) } : null;
}

/**
 * How the window takes part in a fly (Phase 43.4). `start` is called, with the page still on screen, when the position is about to move to
 * another stage by a fly: it captures the window and returns true, or returns false (a flight is already on, no room, reduced motion)
 * and the change is an ordinary fade.
 */
export interface FlyHook {
  start(from: number, to: number, seconds: number): boolean;
}

/**
 * The presentation window's position, delayed across a page change: when the target is on another stage the page on screen fades
 * out first (half of the page group's seconds), then the position moves and the new page fades in (the other half). Within a
 * stage the position follows at once. Instant mode never waits. Returns the position to draw and the opacity (and its duration).
 */
export function useStagedPosition(host: Presentation | null, pages: PagesByName | undefined, target: number, instant: boolean, fly?: FlyHook) {
  const [shown, setShown] = useState(target);
  const [fade, setFade] = useState({ opacity: 1, ms: 0 });
  const latest = useRef({ host, pages, target, instant });
  latest.current = { host, pages, target, instant };
  const flyRef = useRef(fly);
  flyRef.current = fly;
  const fading = useRef(false);
  const arrivedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!host || fading.current) return;
    if (arrivedFor.current !== host.name) {
      // the first snapshot of a presentation (or a window opened mid-flow) goes straight to where the presenter is, with no fade
      arrivedFor.current = host.name;
      setShown(target);
      return;
    }
    const counts = countsOf(pages);
    const change = transitionBetween(host.meta, counts, shown, target);
    if (!change || instant) {
      if (shown !== target) setShown(target);
      return;
    }
    if (change.effect === "thumbnail" && change.to.kind === "page" && target > shown) {
      // the page on screen does not fade out: it shrinks into the thumbnail (drawn by the window) while the new page fades in
      const ms = (change.duration ?? 0.6) * 1000;
      setFade({ opacity: 0, ms: 0 });
      setShown(target);
      requestAnimationFrame(() => setFade({ opacity: 1, ms })); // not cancelled by the re-run that `setShown` causes
      return;
    }
    if (change.effect === "fly" && flyRef.current?.start(shown, target, change.duration ?? DEFAULT_FLY_SECONDS)) {
      // the window drew a frozen copy of the page on screen (before this render changed it) and flies from it to the new page, which is
      // drawn underneath: so the position moves at once and nothing fades
      setFade({ opacity: 1, ms: 0 });
      setShown(target);
      return;
    }
    const half = ((change.duration ?? 0.6) * 1000) / 2;
    fading.current = true;
    setFade({ opacity: 0, ms: half });
    const t = setTimeout(() => {
      setShown(latest.current.target);
      setFade({ opacity: 1, ms: half });
      fading.current = false;
    }, half);
    return () => {
      clearTimeout(t);
      fading.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, shown, instant, host, pages]);
  // the first snapshot is drawn at its own position in the same render, not one render later (which would look like arriving there)
  return { pos: host && arrivedFor.current !== host.name ? target : shown, ...fade };
}

/** A stable key for the stage at `pos`, used to restart the entry animation on the control screen. */
export const stageKey = (host: Presentation, pages: PagesByName | undefined, pos: number): string => identity(stageAt(host.meta, countsOf(pages), pos));

export const useStageKey = (host: Presentation, pages: PagesByName | undefined, pos: number) => useMemo(() => stageKey(host, pages, pos), [host, pages, pos]);
