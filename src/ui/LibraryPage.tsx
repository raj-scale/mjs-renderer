import { useEffect, useState } from "react";
import { ThemeToggle } from "./ThemeToggle";
import { useNavigate } from "react-router-dom";
import { looksLikeProject, useLibrary } from "../storage/library";
import { Modal } from "./Modal";
import type { LibraryEntry } from "../storage/repository";
import { sanitizeSvg } from "../diagram/svg/sanitize";
import { draftFlag, getSettings, setSetting } from "./settings";
import { validateName, type SourceKind } from "../model/presentation";

const fmt = (t: number) => new Date(t).toLocaleString();

export function LibraryPage() {
  const { phase, folderName, entries, error, init, chooseFolder, reconnect, refresh } = useLibrary();
  const [creating, setCreating] = useState(false);
  const [isProject, setIsProject] = useState(false);
  useEffect(() => {
    if (phase === "ready" && entries.length === 0) void looksLikeProject().then(setIsProject);
    else setIsProject(false);
  }, [phase, entries.length, folderName]);
  const [deleting, setDeleting] = useState<LibraryEntry | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (useLibrary.getState().phase === "loading") void init();
  }, [init]);

  // Pick up files changed outside the app.
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  return (
    <div className="page">
      <h1>Diagram Player</h1>
      {error && <div className="error" role="alert">{error}</div>}

      {phase === "loading" && <p>Loading…</p>}

      {phase === "unsupported" && (
        <div className="notice">This app needs a Chromium-based browser (Chrome or Edge) because it saves presentations as files in a folder you choose.</div>
      )}

      {phase === "no-folder" && (
        <div className="notice">
          <p>Choose a folder to keep your presentations in. Each one is saved as a <code>.mmd</code> (Mermaid) or <code>.svg</code> file plus a <code>.json</code> file.</p>
          <button className="primary" onClick={() => void chooseFolder()}>Choose library folder…</button>
          <p className="hint">In the folder chooser the files inside folders look grayed out. That is normal for a folder picker: select the folder itself and press Open or Select.</p>
        </div>
      )}

      {phase === "needs-permission" && (
        <div className="notice">
          <p>The browser needs your permission to open <strong>{folderName}</strong> again.</p>
          <button className="primary" onClick={() => void reconnect()}>Reconnect to folder</button>{" "}
          <button onClick={() => void chooseFolder()}>Choose a different folder…</button>
        </div>
      )}

      {phase === "ready" && (
        <>
          <div className="bar">
            <span className="folder">Folder: <strong>{folderName}</strong></span>
            <button onClick={() => void chooseFolder()}>Change folder…</button>
            <button className="primary" onClick={() => setCreating(true)}>New presentation</button>
            <ThemeToggle />
          </div>
          {entries.length === 0 ? (
            isProject ? (
              <div className="empty" data-testid="library-is-project">
                This folder is a project (it has a <code>project.yaml</code> or numbered section folders), so it opens on the project screen, not here. <a href="#/project">Open the project screen</a>, then choose this folder with "Choose project folder…".
              </div>
            ) : <div className="empty">No presentations yet. Create one, or put a <code>.mmd</code> or <code>.svg</code> file in this folder.</div>
          ) : (
            <table>
              <thead>
                <tr><th>Name</th><th>Type</th><th>Groups</th><th>Last modified</th><th /></tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const openable = e.status === "ok" || e.status === "no-metadata";
                  return (
                    <tr key={e.name}>
                      <td>
                        {e.name}{" "}
                        {e.status !== "ok" && <span className={e.status === "no-metadata" ? "status info" : "status"} title={e.message}>{e.status === "no-metadata" ? "no groups yet" : e.message}</span>}
                      </td>
                      <td>{e.source === "svg" ? "SVG" : "flowchart"}</td>
                      <td>{e.groupCount}</td>
                      <td>{fmt(e.lastModified)}</td>
                      <td className="actions">
                        <button disabled={!openable} title={openable ? undefined : e.message} onClick={() => navigate(`/setup/${encodeURIComponent(e.name)}`)}>Edit</button>
                        <button disabled={!openable || e.groupCount === 0} title={!openable ? e.message : e.groupCount === 0 ? "Create groups in the setup screen first" : undefined} onClick={() => navigate(`/control/${encodeURIComponent(e.name)}`)}>Present</button>
                        <button className="danger" onClick={() => setDeleting(e)}>Delete</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}

      {creating && <NewPresentation onClose={() => setCreating(false)} onCreated={(name) => navigate(`/setup/${encodeURIComponent(name)}`)} />}
      {deleting && <ConfirmDelete entry={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function NewPresentation({ onClose, onCreated }: { onClose: () => void; onCreated: (name: string) => void }) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [kind, setKind] = useState<SourceKind>("mermaid");
  const [svg, setSvg] = useState("");
  const [svgMsg, setSvgMsg] = useState<string | null>(null);
  const { checkName, createPresentation } = useLibrary();
  const entries = useLibrary((l) => l.entries);
  const pageChoices = entries.filter((e) => e.status === "ok");
  const [pages, setPages] = useState<string[]>([]); // the pages to add as page groups, in the order they were ticked
  const togglePage = (n: string) => setPages((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const [draftOn, setDraftOn] = useState(() => getSettings().draftOnImport);

  const change = async (v: string) => {
    setName(v);
    setMsg(v ? await checkName(v) : null);
  };
  /** Checks the SVG as the importer will see it, so the problem shows here and not after the file is written. */
  const changeSvg = (text: string) => {
    setSvg(text);
    if (!text.trim()) return setSvgMsg(null);
    try {
      sanitizeSvg(text);
      setSvgMsg(null);
    } catch (e) {
      setSvgMsg(e instanceof Error ? e.message : String(e));
    }
  };
  const chooseFile = async (file: File | undefined) => {
    if (!file) return;
    changeSvg(await file.text());
    if (!name) {
      const base = file.name.replace(/\.svg$/i, "").replace(/[^A-Za-z0-9 _.-]+/g, "-").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 100);
      if (base && !validateName(base)) void change(base);
    }
  };
  const svgReady = kind === "mermaid" || (svg.trim() !== "" && !svgMsg);
  const submit = async () => {
    const m = await checkName(name);
    if (m) return setMsg(m);
    const err = await createPresentation(name, kind === "svg" ? { kind, source: svg, pages } : { pages });
    if (err) setMsg(err);
    else {
      if (kind === "svg" && draftOn) try { sessionStorage.setItem(draftFlag(name), "1"); } catch { /* the Draft button still works */ }
      onCreated(name);
    }
  };

  return (
    <Modal title="New presentation" onClose={onClose}>
      <label>
        Name
        <input autoFocus value={name} onChange={(e) => void change(e.target.value)} onKeyDown={(e) => e.key === "Enter" && svgReady && void submit()} aria-label="Presentation name" />
      </label>
      <fieldset className="kind">
        <legend>Diagram</legend>
        <label><input type="radio" name="kind" checked={kind === "mermaid"} onChange={() => setKind("mermaid")} data-testid="new-kind-mermaid" /> Mermaid flowchart (type or paste the text next)</label>
        <label><input type="radio" name="kind" checked={kind === "svg"} onChange={() => setKind("svg")} data-testid="new-kind-svg" /> SVG file (from any drawing tool)</label>
      </fieldset>
      {kind === "svg" && (
        <div className="svg-import">
          <label>
            SVG file
            <input type="file" accept=".svg,image/svg+xml" data-testid="svg-file" onChange={(e) => void chooseFile(e.target.files?.[0])} />
          </label>
          <label>
            or paste the SVG text
            <textarea rows={5} spellCheck={false} value={svg} onChange={(e) => changeSvg(e.target.value)} data-testid="svg-text" aria-label="SVG text" />
          </label>
          {svgMsg && <div className="error" role="alert" data-testid="svg-error">{svgMsg}</div>}
          <label className="inline-check">
            <input type="checkbox" data-testid="draft-on-import" checked={draftOn} onChange={(e) => { setDraftOn(e.target.checked); setSetting("draftOnImport", e.target.checked); }} /> Create draft groups when importing (one per top-level shape; you can edit them)
          </label>
        </div>
      )}
      {pageChoices.length > 0 && (
        <fieldset className="kind new-pages" data-testid="new-pages">
          <legend>Pages (optional)</legend>
          <p className="hint">Add other presentations as page groups, in the order you tick them. You can add, remove and reorder them later.</p>
          {pageChoices.map((e) => {
            const at = pages.indexOf(e.name);
            return (
              <label key={e.name}>
                <input type="checkbox" checked={at >= 0} onChange={() => togglePage(e.name)} aria-label={`Add page ${e.name}`} /> {e.name}{at >= 0 ? ` (page ${at + 1})` : ""}
              </label>
            );
          })}
        </fieldset>
      )}
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!name || !!msg || !svgReady} onClick={() => void submit()}>Create</button>
      </div>
    </Modal>
  );
}

function ConfirmDelete({ entry, onClose }: { entry: LibraryEntry; onClose: () => void }) {
  const remove = useLibrary((s) => s.remove);
  return (
    <Modal title={`Delete "${entry.name}"?`} onClose={onClose}>
      <p>
        This permanently deletes <code>{entry.name}{entry.source === "svg" ? ".svg" : ".mmd"}</code> and <code>{entry.name}.json</code> from disk. They are not moved to the trash.
      </p>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="danger" onClick={() => void remove(entry.name).then(onClose)}>Delete permanently</button>
      </div>
    </Modal>
  );
}
