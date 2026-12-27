import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type { LibraryEntry } from "../storage/repository";
import { useThumbnail } from "./useThumbnail";

interface Props {
  section: string;
  presentation: string;
  /** The slides in order, and the one being presented. */
  entries: readonly LibraryEntry[];
  current: string;
  /** Where a slide's control screen is (`scope.control`). */
  hrefFor(name: string): string;
  /** Clicking the slide being presented starts it again from its initial state (any other slide is opened, and starts there). */
  onRestart(): void;
}

/** How wide a thumbnail is, so that every slide is on screen at once: smaller as the presentation has more slides. */
export const cardWidth = (n: number) => (n <= 6 ? 150 : n <= 12 ? 120 : n <= 24 ? 92 : 68);

/**
 * Part 1 of the presenter's progress area (Phase 61): one thumbnail per slide of the presentation, in order, with the slide being
 * presented highlighted. All of them are shown at once (wrapping onto more rows, with smaller thumbnails when there are many), not behind a sideways scroll. Clicking one opens that slide's control screen. The pictures are the slides' own
 * `<slide>.png`, made on demand by `useThumbnail`, so a slide without one is drawn once and kept.
 */
export function SlideStrip({ section, presentation, entries, current, hrefFor, onRestart }: Props) {
  return (
    <ol className="slide-strip" data-testid="slide-strip" aria-label="Slides in this presentation" style={{ "--card-min": `${cardWidth(entries.length)}px` } as React.CSSProperties}>
      {entries.map((e, i) => (
        <SlideCard key={e.name} section={section} presentation={presentation} entry={e} number={i + 1} isCurrent={e.name.toLowerCase() === current.toLowerCase()} href={hrefFor(e.name)} onRestart={onRestart} />
      ))}
    </ol>
  );
}

function SlideCard({ section, presentation, entry, number, isCurrent, href, onRestart }: { section: string; presentation: string; entry: LibraryEntry; number: number; isCurrent: boolean; href: string; onRestart(): void }) {
  const url = useThumbnail(section, presentation, entry);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isCurrent) ref.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [isCurrent]);
  const label = entry.name.replace(/^\d+[-_ ]*/, "") || entry.name;
  return (
    <li ref={ref} className={`slide-card${isCurrent ? " current" : ""}${entry.walkthrough ? " walkthrough" : ""}`} data-walkthrough={entry.walkthrough ? "true" : undefined} data-current={isCurrent ? "true" : undefined} aria-current={isCurrent ? "step" : undefined}>
      <Link to={href} onClick={isCurrent ? (e) => { e.preventDefault(); onRestart(); } : undefined} title={isCurrent ? `Slide ${number}: ${label} (click to start it again)` : `Slide ${number}: ${label}`} aria-label={`${entry.walkthrough ? "Walkthrough. " : ""}Slide ${number}: ${label}${isCurrent ? " (now)" : ""}`}>
        <span className="slide-pic">{url ? <img src={url} alt="" draggable={false} /> : <span className="slide-blank" aria-hidden="true">{number}</span>}</span>
        <span className="slide-cap"><b>{number}</b> {entry.walkthrough && <span className="wt-badge">Walkthrough</span>}{label}</span>
      </Link>
    </li>
  );
}
