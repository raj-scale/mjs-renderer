import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { decideSuggestion, readKitState, type KitState } from "../storage/kitStore";
import { useProject } from "../storage/projectStore";
import { parseIconSvg, type Suggestion } from "../model/kit";
import { ThemeToggle } from "./ThemeToggle";

/** An icon drawn the way the kit draws it: a 1.9px stroke in a tone colour on a tinted tile. */
function IconTile({ inner, color, size = 44 }: { inner: string; color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" role="img" aria-hidden="true" className="kit-icon">
      <rect x="0.6" y="0.6" width="42.8" height="42.8" rx="9" fill={color} fillOpacity="0.14" stroke={color} strokeOpacity="0.5" strokeWidth="1.2" />
      <g transform="translate(11 11) scale(1)" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: inner }} />
    </svg>
  );
}

function EdgePreview({ color, width, dash }: { color: string; width: number; dash?: number[] }) {
  return (
    <svg width="160" height="24" viewBox="0 0 160 24" aria-hidden="true" className="kit-edge">
      <defs><marker id={`kah-${color.slice(1)}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill={color} /></marker></defs>
      <path d="M4 12H152" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash?.join(" ")} markerEnd={`url(#kah-${color.slice(1)})`} />
    </svg>
  );
}

function Preview({ s }: { s: Suggestion }) {
  if (s.type === "icon") {
    // a suggestion file can be written by anything, so the preview only draws an icon that passes the same plain-shapes check as an accepted one
    const inner = parseIconSvg(s.svg);
    return inner ? <IconTile inner={inner} color="#7C8CFF" /> : <span className="kit-feature" role="img" aria-label="not a safe icon">⚠</span>;
  }
  if (s.type === "tone") return <span className="kit-swatch" style={{ background: s.color }} role="img" aria-label={`colour ${s.color}`} />;
  if (s.type === "edge-type") return <EdgePreview color={s.color} width={s.width} dash={s.dash} />;
  return <span className="kit-feature" aria-hidden="true">✦</span>;
}

const detail = (s: Suggestion) =>
  s.type === "tone" ? s.color : s.type === "edge-type" ? `${s.color}, ${s.width}px${s.dash ? ", dashed" : ""}` : s.type === "feature" ? s.description : "line icon, 24 × 24";

function SuggestionCard({ s, onDecide, busy }: { s: Suggestion; onDecide: (status: "accepted" | "declined", note: string) => void; busy: boolean }) {
  const [note, setNote] = useState("");
  return (
    <li className="kit-card" data-testid={`kit-suggestion-${s.id}`}>
      <div className="kit-preview"><Preview s={s} /></div>
      <div className="kit-body">
        <h4><span className="kit-type">{s.type}</span> {s.name}</h4>
        <p className="kit-reason">{s.reason}</p>
        <p className="hint">{detail(s)}{s.slide ? <> · asked for by <code>{s.slide}</code></> : null}</p>
        {s.type === "feature" && <p className="hint">Accepting only records the request; someone has to build it.</p>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => onDecide("accepted", note)} data-testid={`kit-accept-${s.id}`}>Accept</button>
          <button disabled={busy} onClick={() => onDecide("declined", note)} data-testid={`kit-decline-${s.id}`}>Decline</button>
          <input type="text" className="kit-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="A note for the AI (optional)" aria-label={`Note on ${s.name}`} />
        </div>
      </div>
    </li>
  );
}

/**
 * Diagram kit (Phase 57.4): the dictionary the AI draws diagram slides from, and the suggestions it filed for things the kit lacks. The user
 * accepts (the entry joins the project's kit) or declines (it is remembered, with a note the AI can read, so it is not suggested again).
 */
export function KitPage() {
  const { phase, rootName, repo, init } = useProject();
  const [state, setState] = useState<KitState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void init(); }, [init]);
  const load = useCallback(async () => {
    if (!repo) return;
    try { setState(await readKitState(repo.rootDir)); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [repo]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (s: Suggestion, status: "accepted" | "declined", note: string) => {
    if (!repo) return;
    setBusy(true);
    try { await decideSuggestion(repo.rootDir, s, status, note); setError(null); await load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const pending = state?.suggestions.filter((s) => s.status === "pending") ?? [];
  const decided = state?.suggestions.filter((s) => s.status !== "pending") ?? [];
  const kit = state?.loaded.kit, icons = state?.loaded.icons ?? {};

  let main;
  if (phase === "loading") main = <div>Loading…</div>;
  else if (phase !== "ready") main = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else main = (
    <div className="kit-page" data-testid="kit-page">
      <h2>Diagram kit</h2>
      <p>The kit decides how an AI-built diagram slide looks in <strong>{rootName}</strong>: cards, tones, connectors and icons. When the AI needs something the kit does not have, it suggests it here instead of improvising. Accept what you want to keep; the next slide it builds can use it.</p>
      {error && <div className="error" role="alert">{error}</div>}
      {state?.problems.map((p) => <div key={p} className="notice" role="status">{p}</div>)}

      <h3>Waiting for you ({pending.length})</h3>
      {pending.length === 0 && <p className="hint" data-testid="kit-none">Nothing is waiting. Suggestions from the AI appear here.</p>}
      <ul className="kit-list" data-testid="kit-pending">
        {pending.map((s) => <SuggestionCard key={s.id} s={s} busy={busy} onDecide={(st, n) => void decide(s, st, n)} />)}
      </ul>

      {decided.length > 0 && (
        <details className="kit-decided">
          <summary>Decided ({decided.length})</summary>
          <ul data-testid="kit-decided">
            {decided.map((s) => <li key={s.id}><strong>{s.status}</strong> <code>{s.id}</code>{s.note ? <> · “{s.note}”</> : null} <span className="hint">· {s.reason}</span></li>)}
          </ul>
        </details>
      )}

      {kit && (
        <>
          <h3>In the kit</h3>
          <section aria-label="Tones">
            <h4>Tones</h4>
            <p className="kit-tones">{Object.entries(kit.tones).map(([n, c]) => <span key={n} className="kit-tone"><span className="kit-swatch small" style={{ background: c }} />{n}{state!.own.tones.includes(n) ? " (yours)" : ""}</span>)}</p>
          </section>
          <section aria-label="Edge types">
            <h4>Edge types</h4>
            <ul className="kit-edges">{Object.entries(kit.edges).map(([n, e]) => <li key={n}><EdgePreview color={e.color} width={e.width} dash={e.dash} /> {n}{state!.own.edges.includes(n) ? " (yours)" : ""}</li>)}</ul>
          </section>
          <section aria-label="Icons">
            <h4>Icons ({Object.keys(icons).length})</h4>
            <ul className="kit-icons" data-testid="kit-icons">{Object.entries(icons).map(([n, inner]) => <li key={n}><IconTile inner={inner} color="#7C8CFF" size={40} /><span>{n}{state!.own.icons.includes(n) ? " (yours)" : ""}</span></li>)}</ul>
          </section>
          <p className="hint">The AI reads the same kit with <code>dp kit</code>. To edit the colours and sizes yourself, run <code>dp kit-init</code> in the project and change <code>diagram-kit/kit.json</code>.</p>
        </>
      )}
    </div>
  );

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The project folder">{rootName || "Diagram kit"}</span>
        <Link to="/project" className="proj-link">← Project</Link>
        <span className="proj-spacer" />
        <ThemeToggle />
      </header>
      <main className="proj-main" style={{ gridColumn: "1 / -1" }}>{main}</main>
    </div>
  );
}
