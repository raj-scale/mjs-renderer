import type { DrawingProp } from "../model/effects";
import { pathD } from "../model/drawing";

/** A drawing prop as a small picture: its strokes scaled into the box. Decorative, the row carries the name. */
export function DrawingThumb({ p, className = "thumb", size = 28 }: { p: DrawingProp; className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${p.vw} ${p.vh}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      {p.strokes.map((s, i) => (
        <path key={i} d={pathD(s.points)} fill="none" stroke={s.color} strokeWidth={Math.max(s.width, Math.max(p.vw, p.vh) / 24)} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}
