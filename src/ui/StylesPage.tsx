import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useProject } from "../storage/projectStore";
import { BUNDLED_THEMES, bundledThemeNames } from "../model/style/themes";
import { checkThemeText, copyOfBundled, isBundled, starterStyle, validateStyleName } from "../model/style/library";
import { sameStyle } from "../model/style/resolve";
import { Modal } from "./Modal";
import { StylePreview } from "./StylePreview";
import { ThemeToggle } from "./ThemeToggle";
import { useStyles } from "./useStyles";

/**
 * Diagram styles (Phase 50.6): the built-in ones, read only, and the project's own in `styles/`. Opening one shows its JSON, checked as you
 * type, beside a preview. A built-in style can be copied into the project and then edited.
 */
export function StylesPage() {
  const { name } = useParams();
  const { phase, repo, rootName, init } = useProject();
  const lib = useStyles();
  const [dialog, setDialog] = useState<null | { kind: "new" } | { kind: "copy"; from: string }>(null);
  const navigate = useNavigate();
  useEffect(() => { void init(); }, [init]);

  let main;
  if (phase === "loading" || (phase === "ready" && !lib.ready)) main = <div>Loading…</div>;
  else if (phase !== "ready") main = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else if (name) main = <StyleEditor key={name} name={name} lib={lib} onCopy={(from) => setDialog({ kind: "copy", from })} onGone={() => navigate("/styles")} />;
  else main = (
    <div className="empty-state" data-testid="styles-intro">
      <h1>Diagram styles</h1>
      <p>A style is a JSON theme that restyles Mermaid diagrams: colours, fonts, shapes, arrows. Choose one for a presentation on the project screen, and override it for a single slide in the slide's View tab.</p>
      <p>The built-in styles cannot be changed. Copy one into the project to make it your own, or start a new one.</p>
      <button className="primary" onClick={() => setDialog({ kind: "new" })}>New style</button>
    </div>
  );

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The project folder">{rootName}</span>
        <Link to="/project" className="proj-link">← Project</Link>
        <span className="proj-spacer" />
        <ThemeToggle />
      </header>
      <nav className="proj-tree" aria-label="Styles">
        <ul>
          <li><Link to="/styles" className={`tree-section${!name ? " on" : ""}`}><span className="tree-name">Styles</span></Link>
            <ul>
              {lib.bundled.map((n) => <li key={n}><Link to={`/styles/${encodeURIComponent(n)}`} className={`tree-pres${sameStyle(n, name) ? " on" : ""}`}><span className="tree-name">{n}</span><span className="hint"> built in</span></Link></li>)}
              {lib.project.map((n) => <li key={n}><Link to={`/styles/${encodeURIComponent(n)}`} className={`tree-pres${sameStyle(n, name) ? " on" : ""}`}><span className="tree-name">{n}</span></Link></li>)}
              {phase === "ready" && repo && <li><button className="tree-add" onClick={() => setDialog({ kind: "new" })}>+ New style</button></li>}
            </ul>
          </li>
        </ul>
      </nav>
      <main className="proj-main">{main}</main>
      {dialog && repo && (
        <NameDialog
          dialog={dialog}
          existing={lib.project}
          onClose={() => setDialog(null)}
          onDone={async (made) => { setDialog(null); await lib.reload(); navigate(`/styles/${encodeURIComponent(made)}`); }}
        />
      )}
    </div>
  );
}

function NameDialog({ dialog, existing, onClose, onDone }: { dialog: { kind: "new" } | { kind: "copy"; from: string }; existing: string[]; onClose: () => void; onDone: (name: string) => void }) {
  const repo = useProject((s) => s.repo)!;
  const [name, setName] = useState("");
  const [base, setBase] = useState(bundledThemeNames()[0]!);
  const [msg, setMsg] = useState<string | null>(null);
  const bad = name ? validateStyleName(name, existing) : null;
  const submit = async () => {
    if (!name.trim() || bad) return;
    try {
      const text = dialog.kind === "copy" ? copyOfBundled(dialog.from, name.trim()) : starterStyle(name.trim(), base);
      onDone(await repo.createStyle(name, text));
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Modal title={dialog.kind === "copy" ? `Copy "${dialog.from}" into the project` : "New style"} onClose={onClose}>
      <label>Name<input autoFocus value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Style name" placeholder="Course brand" /></label>
      {bad && <div className="error" role="alert">{bad}</div>}
      {dialog.kind === "new" && <label>Start from<select value={base} onChange={(e) => setBase(e.target.value)} aria-label="Start from">{bundledThemeNames().map((n) => <option key={n}>{n}</option>)}</select></label>}
      {name.trim() && !bad && <p className="preview">File: <code>styles/{name.trim()}.theme.json</code></p>}
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons"><button onClick={onClose}>Cancel</button><button className="primary" disabled={!name.trim() || !!bad} onClick={() => void submit()}>Create</button></div>
    </Modal>
  );
}

function StyleEditor({ name, lib, onCopy, onGone }: { name: string; lib: ReturnType<typeof useStyles>; onCopy: (from: string) => void; onGone: () => void }) {
  const repo = useProject((s) => s.repo)!;
  const builtIn = isBundled(name);
  const file = lib.files.find((f) => sameStyle(f.name, name));
  const saved = builtIn ? `${JSON.stringify(BUNDLED_THEMES[bundledThemeNames().find((n) => sameStyle(n, name))!], null, 2)}\n` : file?.text;
  const [text, setText] = useState(saved ?? "");
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const exact = file?.name ?? name;
  // validated as you type; the preview follows once it is valid
  const check = useMemo(() => checkThemeText(text, lib.files, exact), [text, lib.files, exact]);
  const [lastGood, setLastGood] = useState(check.loaded?.theme ?? null);
  useEffect(() => { if (check.loaded) setLastGood(check.loaded.theme); }, [check.loaded]);
  const dirty = !builtIn && text !== saved;

  if (saved === undefined) return <div className="notice" role="alert">There is no style called "{name}". <Link to="/styles">Back to the styles</Link></div>;

  const goToLine = (line: number) => {
    const el = area.current;
    if (!el) return;
    const start = text.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    el.focus();
    el.setSelectionRange(start, start + (text.split("\n")[line - 1]?.length ?? 0));
  };
  const save = async () => {
    try { await repo.writeStyle(exact, text); await lib.reload(); setMsg("Saved."); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="style-editor" data-testid="style-editor">
      <h1>{name}{builtIn && <span className="hint"> built in, read only</span>}</h1>
      <div className="style-cols">
        <div className="style-json">
          <textarea ref={area} value={text} readOnly={builtIn} spellCheck={false} onChange={(e) => { setText(e.target.value); setMsg(null); }} aria-label="Style JSON" data-testid="style-json" />
          <div className="style-status" data-testid="style-status" role="status">
            {check.ok ? <span className="ok">Valid{check.warnings.length ? `, with ${check.warnings.length} warning${check.warnings.length === 1 ? "" : "s"}` : ""}.</span> : (
              <span className="error">{check.error!.message}{check.error!.line !== undefined && <> <button className="link" onClick={() => goToLine(check.error!.line!)}>Line {check.error!.line}</button></>}</span>
            )}
            {check.warnings.map((w) => <div key={w} className="hint" data-testid="style-warning">{w}</div>)}
          </div>
          <div className="row">
            {builtIn ? <button className="primary" onClick={() => onCopy(bundledThemeNames().find((n) => sameStyle(n, name))!)}>Copy into the project…</button> : (
              <>
                <button className="primary" disabled={!dirty || !check.ok} onClick={() => void save()}>Save</button>
                <button disabled={!dirty} onClick={() => setText(saved)}>Revert</button>
                <button className="danger" onClick={() => setDeleting(true)}>Delete…</button>
              </>
            )}
            {msg && <span className="hint" role="status">{msg}</span>}
          </div>
          {!builtIn && <p className="hint">Saved as <code>styles/{exact}.theme.json</code>. A style can <code>extends</code> a built-in one and change only some values.</p>}
        </div>
        <StylePreview theme={lastGood} />
      </div>
      {deleting && (
        <Modal title={`Delete style "${exact}"?`} onClose={() => setDeleting(false)}>
          <p>Presentations and slides that use it show plain Mermaid until you pick another.</p>
          <div className="buttons"><button onClick={() => setDeleting(false)}>Cancel</button><button className="danger" onClick={() => void repo.deleteStyle(exact).then(async () => { await lib.reload(); onGone(); })}>Delete permanently</button></div>
        </Modal>
      )}
    </div>
  );
}
