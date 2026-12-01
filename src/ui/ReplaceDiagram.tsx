import { useState } from "react";
import { renderSvg } from "../diagram/svg/render";
import { sanitizeSvg } from "../diagram/svg/sanitize";
import { fingerprints } from "../diagram/svg/fingerprint";
import { matchUnits, type MatchResult } from "../diagram/svg/match";
import type { Meta } from "../model/presentation";
import { allElements } from "../model/tree";
import { Modal } from "./Modal";

interface Report extends MatchResult {
  /** Lost old elements as "name (group)". */
  lostNames: string[];
  newSvg: string;
}

/** Lays out a diagram off screen and fingerprints its units. */
function measure(source: string) {
  const rendered = renderSvg(source);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;visibility:hidden;pointer-events:none";
  host.innerHTML = rendered.svg;
  document.body.append(host);
  try {
    const svg = host.querySelector("svg")!;
    const index = rendered.buildIndex(svg as unknown as SVGElement);
    return { fps: fingerprints(index, svg), labels: index.labels ?? new Map<string, string>() };
  } finally {
    host.remove();
  }
}

/** Compares the SVG on file with a replacement and reports what would carry over. Nothing changes until Apply. */
export function ReplaceDiagram({ oldSource, meta, onApply, onClose }: {
  oldSource: string;
  meta: Meta;
  onApply(newSource: string, map: ReadonlyMap<string, string>): void;
  onClose(): void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  const compare = (source: string) => {
    setText(source);
    setReport(null);
    if (!source.trim()) return setError(null);
    try {
      sanitizeSvg(source);
      const before = measure(oldSource), after = measure(source);
      const result = matchUnits(before.fps, after.fps);
      const groupOf = new Map<string, string>();
      meta.groups.forEach((g, i) => allElements(g).forEach((k) => groupOf.set(k, g.name || `Group ${i + 1}`)));
      meta.base?.forEach((k) => groupOf.set(k, "always visible"));
      // Only elements that a group (or the base) uses matter to the author; an unused lost element changes nothing.
      const lostNames = result.lost.filter((k) => groupOf.has(k)).map((k) => `${before.labels.get(k) ?? k} (${groupOf.get(k)})`);
      setReport({ ...result, lostNames, newSvg: source });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Modal title="Replace diagram" onClose={onClose}>
      <p className="hint">Choose the re-exported SVG. Groups follow their elements by id, or by text, shape and position. Nothing changes until you apply.</p>
      <label>
        SVG file
        <input type="file" accept=".svg,image/svg+xml" data-testid="replace-file" onChange={(e) => void e.target.files?.[0]?.text().then(compare)} />
      </label>
      <label>
        or paste the SVG text
        <textarea rows={4} spellCheck={false} value={text} onChange={(e) => compare(e.target.value)} data-testid="replace-text" aria-label="Replacement SVG text" />
      </label>
      {error && <div className="error" role="alert" data-testid="replace-error">{error}</div>}
      {report && (
        <div className="replace-report" data-testid="replace-report">
          <p>
            <strong data-testid="replace-matched">{report.map.size} matched</strong> ({report.byKey} by id, {report.byFingerprint} by text, shape and position) ·{" "}
            <span className={report.lost.length ? "bad" : ""} data-testid="replace-lost">{report.lost.length} not found</span> ·{" "}
            <span data-testid="replace-added">{report.added.length} new</span>
          </p>
          {report.lostNames.length > 0 && (
            <>
              <p>These group members have no partner and will need fixing (they show as missing in their group):</p>
              <ul data-testid="replace-lost-list">{report.lostNames.slice(0, 12).map((n, i) => <li key={i}>{n}</li>)}{report.lostNames.length > 12 && <li>and {report.lostNames.length - 12} more</li>}</ul>
            </>
          )}
          {report.added.length > 0 && <p>New elements are not in any group yet.</p>}
        </div>
      )}
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!report} data-testid="replace-apply" onClick={() => report && onApply(report.newSvg, report.map)}>Apply</button>
      </div>
    </Modal>
  );
}
