import { useMemo, useState } from "react";
import { sameName, type Meta } from "../model/presentation";
import { runAt, runItems, stageRuns, transitionAfter } from "../model/flowMap";
import { countsOf, type PagesByName } from "./useFlow";
import { colorOf } from "./colors";

interface Props {
  host: Meta;
  pages: PagesByName;
  /** The flat position now. */
  pos: number;
  /** Jumping is only allowed once the presentation can be played. */
  ready: boolean;
  onJump(pos: number): void;
  /** The map (Phase 43.5): whether the presentation window shows it, and how to open or close it. Absent when there is no map to show. */
  mapOpen?: boolean;
  onMap?(open: boolean): void;
  /** The glow (Phase 43.6): glowing connectors on the map and a ring when a page is entered. */
  glow?: boolean;
  onGlow?(on: boolean): void;
}

const KEY = "dp-flow-open";

const effectText = (effect: string, duration?: number) => {
  const secs = duration !== undefined ? ` (${duration}s)` : "";
  return effect === "thumbnail" ? `shrinks into a thumbnail${secs}` : effect === "fly" ? `flies to the next page${secs}` : `fades${secs}`;
};

/**
 * The flow as a strip of stages (Phase 43.2): one card per run of the timeline, each listing the places in it you can jump to, with
 * the current position marked and the way each stage goes out to the next. Shown only when the presentation has page groups.
 * Plain 2D: it needs no 3D, and it is where the inner groups of a page are listed.
 */
export function FlowStrip({ host, pages, pos, ready, onJump, mapOpen = false, onMap, glow = false, onGlow }: Props) {
  const runs = useMemo(() => stageRuns(host, countsOf(pages)), [host, pages]);
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
  });
  if (!host.groups.some((g) => g.page)) return null;
  const current = runAt(runs, pos);
  const metaOf = (name: string): Meta | undefined => Object.entries(pages).find(([n]) => sameName(n, name))?.[1].presentation.meta;
  return (
    <details className="sequence flow-strip" data-testid="flow-strip" open={open}>
      <summary
        onClick={(e) => {
          e.preventDefault();
          const next = !open;
          setOpen(next);
          try { if (next) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "0"); } catch { /* not remembered */ }
        }}
      >
        <h2>Flow ({runs.length} stages)</h2>
      </summary>
      {onMap && (
        <div className="flow-map-bar">
          <button type="button" className="flow-map-toggle" data-testid="flow-map-toggle" aria-pressed={mapOpen} title="Show every stage of the flow side by side in the presentation window (M)" onClick={() => onMap(!mapOpen)}>
            {mapOpen ? "Close the map" : "Show the map"} <kbd>M</kbd>
          </button>
          {onGlow && (
            <label className="check flow-glow" title="Glowing connectors with pulses on the map, and a ring when a page is entered. The first time, the presentation window loads a 3D library (about 140 KB).">
              <input type="checkbox" data-testid="flow-glow" checked={glow} onChange={(e) => onGlow(e.target.checked)} /> Glow
            </label>
          )}
          {mapOpen && <span className="hint" data-testid="flow-map-hint">The map is showing in the presentation window. Click a stage below to go there, or press Esc.</span>}
        </div>
      )}
      <ol className="flow-runs">
        {runs.map((run, i) => {
          const pageName = run.stage.kind === "page" ? run.stage.name : null;
          const items = runItems(host, pageName ? metaOf(pageName) : undefined, run);
          const after = transitionAfter(runs, i);
          return (
            <li key={run.index} className={`flow-run${i === current ? " current" : ""}`} data-testid="flow-run" data-kind={run.stage.kind} data-current={i === current}>
              <button type="button" className="flow-run-title" data-testid="flow-run-title" disabled={!ready} title={ready ? "Go to the start of this stage" : "Not ready to present yet"} onClick={() => onJump(items[0]?.pos ?? run.from)}>
                {pageName ? `Page: ${pageName}` : "This presentation"}
              </button>
              <ul className="flow-items">
                {items.map((it) => (
                  <li key={it.pos}>
                    <button
                      type="button"
                      className={`flow-item${it.pos === pos ? " here" : it.pos < pos ? " done" : ""}`}
                      style={it.group && it.index !== undefined ? { borderLeftColor: colorOf(it.group, it.index) } : undefined}
                      data-testid="flow-item"
                      data-pos={it.pos}
                      aria-current={it.pos === pos ? "step" : undefined}
                      disabled={!ready}
                      title={ready ? "Jump here" : "Not ready to present yet"}
                      onClick={() => onJump(it.pos)}
                    >
                      {it.kind === "entry" ? `Enter · ${it.name}` : it.name}
                    </button>
                  </li>
                ))}
              </ul>
              {after && <div className="flow-transition" data-testid="flow-transition" data-effect={after.effect}>↓ {effectText(after.effect, after.duration)}</div>}
            </li>
          );
        })}
      </ol>
    </details>
  );
}
