import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import { emptyPage, emptyScene, emptyWalkthrough, serializeStory, slideForPage, type Story, type StoryPage as Page, type StoryScene, type StoryWalkthrough } from "../model/story";
import { useProject } from "../storage/projectStore";
import { Modal } from "./Modal";
import { ThumbZoom } from "./ThumbZoom";
import { RichText } from "./RichText";
import { ThemeToggle } from "./ThemeToggle";
import { useThumbnail } from "./useThumbnail";
import type { LibraryEntry } from "../storage/repository";

const enc = encodeURIComponent;

function move<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** Stands in for a slide that does not exist, so the thumbnail hook can still be called (status "error" draws nothing). */
const NO_SLIDE = { name: "", status: "error", lastModified: 0 } as unknown as LibraryEntry;

/** What a page looks like on the slide: its thumbnail, or a TBD picture while the slide has not been made. */
function PageThumb({ section, presentation, entry }: { section: string; presentation: string; entry: LibraryEntry | null }) {
  const url = useThumbnail(section, presentation, entry ?? NO_SLIDE);
  if (entry && url) return <ThumbZoom url={url} name={entry.name} className="story-thumb-img" />;
  if (entry) return <div className="story-thumb-tbd" role="img" aria-label={`Slide ${entry.name} is being drawn`}><span>…</span></div>;
  return (
    <svg className="story-thumb-tbd" viewBox="0 0 160 90" role="img" aria-label="Slide not created yet (TBD)">
      <rect x="1" y="1" width="158" height="88" rx="6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.55" />
      <text x="80" y="52" textAnchor="middle" fontSize="26" fontWeight="700" fill="currentColor" opacity="0.6" fontFamily="system-ui, sans-serif">TBD</text>
      <text x="80" y="70" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.5" fontFamily="system-ui, sans-serif">slide not created</text>
    </svg>
  );
}

/**
 * Write a story (Phase 72, DESIGN.md section 48): the template's structure is built in, so the file always has the headings the
 * `story-to-slides` skill reads. Text fields are rich (bold, italic, code), stored as inline Markdown.
 */
export function StoryPage() {
  const { section = "", name = "" } = useParams();
  const { phase, repo, init } = useProject();
  const [story, setStory] = useState<Story | null>(null);
  const [saved, setSaved] = useState("");
  const [built, setBuilt] = useState(false);
  const [slides, setSlides] = useState<LibraryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { void init(); }, [init]);
  useEffect(() => {
    if (!repo) return;
    let dead = false;
    setStory(null);
    void (async () => {
      try {
        const s = await repo.readStory(section, name);
        const info = (await repo.listStories(section)).find((x) => x.name === name);
        let list: LibraryEntry[] = [];
        if (info?.presentation) { try { list = (await repo.slides(section, name)).entries; } catch { /* no slides yet */ } }
        if (!dead) { setStory(s); setSaved(serializeStory(s)); setBuilt(!!info?.presentation); setSlides(list); setError(null); }
      } catch (e) {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { dead = true; };
  }, [repo, section, name]);

  const goneRef = useRef(false);
  const dirty = !!story && serializeStory(story) !== saved;
  const blocker = useBlocker(() => dirty && !goneRef.current);
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [dirty]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!repo || !story) return false;
    try {
      await repo.writeStory(section, name, story);
      void useProject.getState().refresh();
      setSaved(serializeStory(story));
      setError(null);
      setStatus("Saved");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, [repo, story, section, name]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void save(); } };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [save]);
  useEffect(() => { if (dirty) setStatus(null); }, [dirty]);

  const remove = async () => {
    if (!repo) return;
    try {
      await repo.deleteStory(section, name);
      await useProject.getState().refresh();
      goneRef.current = true; // nothing is left to save, so leaving must not ask
      setDeleting(false);
      navigate(`/project/${enc(section)}`);
    } catch (e) {
      setDeleting(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const edit = (f: (s: Story) => Story) => setStory((s) => (s ? f(s) : s));
  const setScene = (i: number, patch: Partial<StoryScene>) => edit((s) => ({ ...s, scenes: s.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const setPage = (i: number, j: number, patch: Partial<Page>) => setScene(i, { pages: story!.scenes[i]!.pages.map((p, k) => (k === j ? { ...p, ...patch } : p)) });

  const setWalk = (i: number, j: number, patch: Partial<StoryWalkthrough>) => setScene(i, { walkthroughs: (story!.scenes[i]!.walkthroughs ?? []).map((w, k) => (k === j ? { ...w, ...patch } : w)) });
  const slideNames = slides.map((e) => e.name);

  let body;
  if (phase === "loading" || (phase === "ready" && !story && !error)) body = <div>Loading…</div>;
  else if (phase !== "ready") body = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else if (!story) body = <div className="notice">{error} <Link to={`/project/${enc(section)}`}>Back to the section</Link></div>;
  else body = (
    <div className="story" data-testid="story-editor">
      <p className="crumb"><Link to="/project">Project</Link> / <Link to={`/project/${enc(section)}`}>{section}</Link> / <code>{name}.story.md</code></p>
      <div className="story-head">
        <h2>Story</h2>
        <span className="hint">
          {built ? <>Its presentation: <Link to={`/project/${enc(section)}/${enc(name)}`}>{name}/</Link></> : <>Its presentation <code>{name}/</code> is not built yet: ask the AI to build it from this story (skill <code>story-to-slides</code>).</>}
        </span>
        <span className="story-actions">
          {status && <span className="hint" role="status">{status}</span>}
          <button className="primary" disabled={!dirty} onClick={() => void save()} data-testid="story-save">Save</button>
        </span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}

      <label className="story-field">Title
        <input value={story.title} onChange={(e) => edit((s) => ({ ...s, title: e.target.value }))} aria-label="Story title" placeholder="E.g., Acme Home: Set the stage" />
      </label>
      <div className="story-fixed">
        <span>Prefix <code>{story.prefix}</code></span>
        <span>Name <code>{story.name}</code></span>
        <span className="hint">The name is the file's name and the presentation folder's name. It does not change.</span>
      </div>
      <div className="story-field">Episode
        <RichText value={story.episode} onChange={(episode) => edit((s) => ({ ...s, episode }))} label="Episode" multiline placeholder="What this episode achieves, in one or two sentences." testId="story-episode" />
      </div>

      <h3>Scenes</h3>
      {story.scenes.map((sc, i) => (
        <section key={i} className="story-scene" data-testid={`scene-${i + 1}`} aria-label={`Scene ${i + 1}`}>
          <div className="story-row">
            <h4>Scene {i + 1}</h4>
            <input value={sc.title} onChange={(e) => setScene(i, { title: e.target.value })} aria-label={`Scene ${i + 1} title`} placeholder="Short name" />
            <span className="story-tools">
              <button onClick={() => edit((s) => ({ ...s, scenes: move(s.scenes, i, -1) }))} disabled={i === 0} aria-label={`Move scene ${i + 1} up`} title="Move up">↑</button>
              <button onClick={() => edit((s) => ({ ...s, scenes: move(s.scenes, i, 1) }))} disabled={i === story.scenes.length - 1} aria-label={`Move scene ${i + 1} down`} title="Move down">↓</button>
              <button onClick={() => edit((s) => ({ ...s, scenes: s.scenes.filter((_, k) => k !== i) }))} aria-label={`Delete scene ${i + 1}`} title="Delete scene">✕</button>
            </span>
          </div>
          <div className="story-field">What the learner should conclude, and whether it builds on the previous scene or starts fresh
            <RichText value={sc.summary} onChange={(summary) => setScene(i, { summary })} label={`Scene ${i + 1} summary`} multiline placeholder="One or two sentences." />
          </div>
          {sc.pages.length === 0 && !(sc.walkthroughs ?? []).length && <p className="hint">No pages: the AI decides how many slides this scene needs and what goes on each.</p>}
          {sc.pages.map((pg, j) => (
            <div key={j} className="story-page" data-testid={`page-${i + 1}-${j + 1}`} role="group" aria-label={`Page ${i + 1}.${j + 1}`}>
              {(() => {
                const guess = slideForPage({ ...pg, slide: undefined }, slides.map((e) => e.name));
                const shown = slideForPage(pg, slides.map((e) => e.name));
                return (
                  <div className="story-thumb" data-testid={`page-thumb-${i + 1}-${j + 1}`}>
                    <PageThumb section={section} presentation={name} entry={slides.find((e) => e.name === shown) ?? null} />
                    {slides.length > 0 && (
                      <select value={pg.slide ?? ""} onChange={(e) => setPage(i, j, { slide: e.target.value })} aria-label={`Slide for page ${i + 1}.${j + 1}`}>
                        <option value="">{guess ? `Auto: ${guess}` : "No slide yet"}</option>
                        {slides.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                      </select>
                    )}
                  </div>
                );
              })()}
              <div className="story-page-body">
              <div className="story-row">
                <h5>Page {i + 1}.{j + 1}</h5>
                <input value={pg.title} onChange={(e) => setPage(i, j, { title: e.target.value })} aria-label={`Page ${i + 1}.${j + 1} title`} placeholder="Short name" />
                <span className="story-tools">
                  <button onClick={() => setScene(i, { pages: move(sc.pages, j, -1) })} disabled={j === 0} aria-label={`Move page ${i + 1}.${j + 1} up`} title="Move up">↑</button>
                  <button onClick={() => setScene(i, { pages: move(sc.pages, j, 1) })} disabled={j === sc.pages.length - 1} aria-label={`Move page ${i + 1}.${j + 1} down`} title="Move down">↓</button>
                  <button onClick={() => setScene(i, { pages: sc.pages.filter((_, k) => k !== j) })} aria-label={`Delete page ${i + 1}.${j + 1}`} title="Delete page">✕</button>
                </span>
              </div>
              <div className="story-field">On screen (one line is one click)
                <ol className="story-clicks">
                  {pg.onScreen.map((b, k) => (
                    <li key={k}>
                      <RichText value={b} onChange={(v) => setPage(i, j, { onScreen: pg.onScreen.map((x, m) => (m === k ? v : x)) })} label={`Page ${i + 1}.${j + 1} click ${k + 1}`} placeholder="Something that appears" onEnter={() => setPage(i, j, { onScreen: [...pg.onScreen.slice(0, k + 1), "", ...pg.onScreen.slice(k + 1)] })} />
                      <span className="story-tools">
                        <button onClick={() => setPage(i, j, { onScreen: move(pg.onScreen, k, -1) })} disabled={k === 0} aria-label={`Move click ${k + 1} up`} title="Move up">↑</button>
                        <button onClick={() => setPage(i, j, { onScreen: move(pg.onScreen, k, 1) })} disabled={k === pg.onScreen.length - 1} aria-label={`Move click ${k + 1} down`} title="Move down">↓</button>
                        <button onClick={() => setPage(i, j, { onScreen: pg.onScreen.filter((_, m) => m !== k) })} aria-label={`Delete click ${k + 1}`} title="Delete">✕</button>
                      </span>
                    </li>
                  ))}
                </ol>
                <button onClick={() => setPage(i, j, { onScreen: [...pg.onScreen, ""] })} aria-label={`Add a click to page ${i + 1}.${j + 1}`}>+ Add a click</button>
              </div>
              <div className="story-field">Footnote (optional, one line at the bottom of the slide)
                <RichText value={pg.footnote} onChange={(footnote) => setPage(i, j, { footnote })} label={`Page ${i + 1}.${j + 1} footnote`} placeholder="E.g., a source or a reminder" />
              </div>
              </div>
            </div>
          ))}
          {(sc.walkthroughs ?? []).map((w, j) => {
            const id = `${i + 1}.${j + 1}`;
            const walks = sc.walkthroughs ?? [];
            const shown = slideForPage(w, slideNames);
            const guess = slideForPage({ title: w.title }, slideNames);
            const list = (key: "objectives" | "references", noun: string, placeholder: string) => (
              <ol className="story-clicks">
                {w[key].map((b, k) => (
                  <li key={k}>
                    <RichText value={b} onChange={(v) => setWalk(i, j, { [key]: w[key].map((x, m) => (m === k ? v : x)) })} label={`Walkthrough ${id} ${noun} ${k + 1}`} placeholder={placeholder} onEnter={() => setWalk(i, j, { [key]: [...w[key], ""] })} />
                    <span className="story-tools">
                      <button onClick={() => setWalk(i, j, { [key]: move(w[key], k, -1) })} disabled={k === 0} aria-label={`Move ${noun} ${k + 1} up`} title="Move up">↑</button>
                      <button onClick={() => setWalk(i, j, { [key]: move(w[key], k, 1) })} disabled={k === w[key].length - 1} aria-label={`Move ${noun} ${k + 1} down`} title="Move down">↓</button>
                      <button onClick={() => setWalk(i, j, { [key]: w[key].filter((_, m) => m !== k) })} aria-label={`Delete ${noun} ${k + 1}`} title="Delete">✕</button>
                    </span>
                  </li>
                ))}
              </ol>
            );
            return (
              <div key={`w${j}`} className={`story-page story-walk${w.suggested ? " suggested" : ""}`} data-testid={`walkthrough-${id}`} role="group" aria-label={`Walkthrough ${id}`}>
                <div className="story-thumb" data-testid={`walk-thumb-${id}`}>
                  <PageThumb section={section} presentation={name} entry={slides.find((e) => e.name === shown) ?? null} />
                  {slides.length > 0 && (
                    <select value={w.slide ?? ""} onChange={(e) => setWalk(i, j, { slide: e.target.value })} aria-label={`Slide for walkthrough ${id}`}>
                      <option value="">{guess ? `Auto: ${guess}` : "No slide yet"}</option>
                      {slides.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                    </select>
                  )}
                </div>
                <div className="story-page-body">
                  {w.suggested && (
                    <div className="walk-suggest" role="status" data-testid={`walk-suggested-${id}`}>
                      <span><b>Suggested by the AI.</b> It becomes a slide only when you accept it.</span>
                      <button className="primary" onClick={() => setWalk(i, j, { suggested: undefined })} aria-label={`Accept walkthrough ${id}`}>Accept</button>
                      <button onClick={() => setScene(i, { walkthroughs: walks.filter((_, k) => k !== j) })} aria-label={`Decline walkthrough ${id}`}>Decline</button>
                    </div>
                  )}
                  <div className="story-row">
                    <h5><span className="wt-badge">Walkthrough</span> {id}</h5>
                    <input value={w.title} onChange={(e) => setWalk(i, j, { title: e.target.value })} aria-label={`Walkthrough ${id} title`} placeholder="Short name" />
                    <span className="story-tools">
                      <button onClick={() => setScene(i, { walkthroughs: move(walks, j, -1) })} disabled={j === 0} aria-label={`Move walkthrough ${id} up`} title="Move up">↑</button>
                      <button onClick={() => setScene(i, { walkthroughs: move(walks, j, 1) })} disabled={j === walks.length - 1} aria-label={`Move walkthrough ${id} down`} title="Move down">↓</button>
                      <button onClick={() => setScene(i, { walkthroughs: walks.filter((_, k) => k !== j) })} aria-label={`Delete walkthrough ${id}`} title="Delete walkthrough">✕</button>
                    </span>
                  </div>
                  <div className="story-field">What this walkthrough is for
                    <RichText value={w.description} onChange={(description) => setWalk(i, j, { description })} label={`Walkthrough ${id} description`} multiline placeholder="One or two sentences." />
                  </div>
                  <div className="story-field">Learning objectives (shown on the walkthrough slide)
                    {list("objectives", "objective", "What the learner will be able to do")}
                    <button onClick={() => setWalk(i, j, { objectives: [...w.objectives, ""] })} aria-label={`Add an objective to walkthrough ${id}`}>+ Add an objective</button>
                  </div>
                  <div className="story-field">References: the components shown on the screen
                    {list("references", "reference", "A component, notebook, table or tool")}
                    <button onClick={() => setWalk(i, j, { references: [...w.references, ""] })} aria-label={`Add a reference to walkthrough ${id}`}>+ Add a reference</button>
                  </div>
                </div>
              </div>
            );
          })}
          <button onClick={() => setScene(i, { pages: [...sc.pages, emptyPage()] })} aria-label={`Add a page to scene ${i + 1}`}>+ Add a page</button>
          <button onClick={() => setScene(i, { walkthroughs: [...(sc.walkthroughs ?? []), emptyWalkthrough()] })} aria-label={`Add a walkthrough to scene ${i + 1}`}>+ Add a walkthrough</button>
        </section>
      ))}
      <button onClick={() => edit((s) => ({ ...s, scenes: [...s.scenes, emptyScene()] }))} data-testid="add-scene">+ Add a scene</button>
      <div className="danger-zone"><button className="danger" onClick={() => setDeleting(true)} data-testid="story-delete">Delete story…</button></div>
      <p className="hint">Saved as <code>{section}/{name}.story.md</code>. Narration is not written here: the AI writes it, as the words the instructor says.</p>
    </div>
  );

  return (
    <div className="proj proj-story">
      <header className="proj-bar">
        <Link to="/project" className="proj-home"><strong>Diagram Player</strong></Link>
        <ThemeToggle />
      </header>
      <main className="proj-main story-main">{body}</main>
      {deleting && (
        <Modal title={`Delete story "${story?.title || name}"?`} onClose={() => setDeleting(false)}>
          <p>This permanently deletes <code>{name}.story.md</code>. {built ? <>The presentation folder <code>{name}/</code> is not touched.</> : null} It is not moved to the trash.</p>
          <div className="buttons">
            <button onClick={() => setDeleting(false)}>Cancel</button>
            <button className="danger" onClick={() => void remove()}>Delete permanently</button>
          </div>
        </Modal>
      )}
      {blocker.state === "blocked" && (
        <Modal title="Unsaved changes" onClose={() => blocker.reset()}>
          <p>This story has changes that are not saved.</p>
          <div className="buttons">
            <button onClick={() => blocker.reset()}>Stay</button>
            <button className="danger" onClick={() => blocker.proceed()}>Discard changes</button>
            <button className="primary" onClick={() => void save().then((ok) => ok && blocker.proceed())}>Save and leave</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
