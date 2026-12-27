import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { sanitizeSvg } from "../diagram/svg/sanitize";
import { sameName, validateName, type SourceKind } from "../model/presentation";
import { folderName, moveItem, nextNumber, pad, parseFolder, RESERVED_SLIDE, validateNumber, validateTitle, searchEntries, type ProjectMeta, type SearchEntry, type SectionMeta } from "../model/project";
import { useProject, type SectionNode } from "../storage/projectStore";
import { searchTemplates } from "../model/template";
import { StylePicker } from "./StylePicker";
import { useStyles } from "./useStyles";
import type { SlideList, StoryInfo, TemplateInfo } from "../storage/project";
import { Modal } from "./Modal";
import { useThumbnail } from "./useThumbnail";
import { ThumbZoom } from "./ThumbZoom";
import { useTemplateThumbnail, ensureTemplateThumbnail } from "./useTemplateThumbnail";
import { TagChips, TagsField } from "./tags";
import { ThemeToggle } from "./ThemeToggle";

const enc = encodeURIComponent;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The home screen (Phase 49): a project is a folder of numbered sections, each with numbered presentations, each with slides in an order
 * the user sets by dragging. The tree is always on the left; what is chosen in it fills the right.
 */
export function ProjectPage() {
  const { section, presentation } = useParams();
  const [params, setParams] = useSearchParams();
  const { phase, rootName, tree, error, init, chooseRoot, reconnect, refresh } = useProject();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"new-root" | "new-section" | { presentationIn: string } | { storyIn: string } | null>(null);

  // a different project has different sections: leave the address of the old project's section or presentation
  const openAnother = async () => {
    const before = useProject.getState().repo;
    await chooseRoot();
    if (useProject.getState().repo !== before) navigate("/project");
  };

  useEffect(() => { void init(); }, [init]);
  useEffect(() => {
    const on = () => { if (useProject.getState().phase === "ready") void refresh(); };
    window.addEventListener("focus", on);
    return () => window.removeEventListener("focus", on);
  }, [refresh]);

  if (phase === "loading") return <div className="page">Loading…</div>;
  if (phase === "unsupported") {
    return <div className="page"><h1>Diagram Player</h1><div className="notice">This app needs a Chromium browser (Chrome or Edge) to read and write your project folder.</div></div>;
  }
  if (phase === "no-folder") {
    return (
      <div className="welcome" data-testid="welcome">
        <div className="welcome-card">
          <h1>Diagram Player</h1>
          <p>Keep your work in one project folder. A project holds <strong>sections</strong>, each section holds <strong>presentations</strong>, and each presentation holds the <strong>slides</strong> you present.</p>
          <div className="welcome-actions">
            <button className="primary" onClick={() => void chooseRoot()}>Choose project folder…</button>
            <button onClick={() => setDialog("new-root")}>Create new project folder…</button>
          </div>
          {error && <div className="error" role="alert">{error}</div>}
          <p className="hint">Pick a folder that already holds a project to open it. Anything else you put in the folder is left alone.</p>
          <p className="hint"><Link to="/library">Open an older flat library</Link></p>
        </div>
        {dialog === "new-root" && <NewRoot onClose={() => setDialog(null)} />}
      </div>
    );
  }
  if (phase === "needs-permission") {
    return (
      <div className="welcome">
        <div className="welcome-card">
          <h1>Diagram Player</h1>
          <p>The browser needs your permission to open <strong>{rootName}</strong> again.</p>
          <div className="welcome-actions">
            <button className="primary" onClick={() => void reconnect()}>Reconnect to {rootName}</button>
            <button onClick={() => void chooseRoot()}>Choose another folder…</button>
          </div>
          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </div>
    );
  }

  const q = params.get("q") ?? "";
  const node = tree.find((n) => n.section.folder === section);
  const pres = node?.presentations.find((p) => p.folder === presentation);
  let main: ReactNode;
  if (section && !node) main = <NotFound what={`The section "${section}"`} />;
  else if (node && presentation && !pres) main = <NotFound what={`The presentation "${presentation}"`} back={`/project/${enc(node.section.folder)}`} />;
  else if (node && pres) main = <PresentationView key={`${node.section.folder}/${pres.folder}`} node={node} presentation={pres.folder} />;
  else if (node) main = <SectionView key={node.section.folder} node={node} onNewPresentation={() => setDialog({ presentationIn: node.section.folder })} />;
  else if (q.trim()) main = <SearchResults q={q} />;
  else main = <ProjectHome tree={tree} onNewSection={() => setDialog("new-section")} />;

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The project folder" data-testid="project-name">{rootName}</span>
        <details className="proj-menu">
          <summary>Change project</summary>
          <div className="proj-menu-body">
            <button onClick={() => void openAnother()}>Open another project folder…</button>
            <button onClick={() => setDialog("new-root")}>Create new project folder…</button>
            <Link to="/library">Open an older flat library</Link>
          </div>
        </details>
        <Link to="/templates" className="proj-link" data-testid="templates-link">Templates</Link>
        <Link to="/styles" className="proj-link" data-testid="styles-link">Styles</Link>
        <Link to="/images" className="proj-link" data-testid="images-link">Images</Link>
        <Link to="/kit" className="proj-link" data-testid="kit-link">Diagram kit</Link>
        <Link to="/skills" className="proj-link" data-testid="skills-link">AI skills</Link>
        <span className="proj-spacer" />
        <input
          type="search"
          className="proj-search"
          aria-label="Search the project"
          placeholder="Search tags, names and notes"
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            if (section) navigate(v ? `/project?q=${enc(v)}` : "/project");
            else setParams(v ? { q: v } : {}, { replace: true });
          }}
        />
        <ThemeToggle />
      </header>
      {error && <div className="error" role="alert">{error}</div>}
      <nav className="proj-tree" aria-label="Project">
        <ul>
          {tree.map((n) => (
            <li key={n.section.folder}>
              <Link to={`/project/${enc(n.section.folder)}`} className={`tree-section${n.section.folder === section && !presentation ? " on" : ""}`} aria-current={n.section.folder === section && !presentation ? "page" : undefined}>
                <span className="nn">{pad(n.section.nn)}</span>
                <span className="tree-name">{n.section.title}</span>
              </Link>
              <ul>
                {n.presentations.map((p) => (
                  <li key={p.folder}>
                    <Link to={`/project/${enc(n.section.folder)}/${enc(p.folder)}`} className={`tree-pres${n.section.folder === section && p.folder === presentation ? " on" : ""}`} aria-current={n.section.folder === section && p.folder === presentation ? "page" : undefined}>
                      <span className="nn">{pad(p.nn)}</span>
                      <span className="tree-name">{p.title}</span>
                      <span className="tree-count" title={plural(p.slides, "slide")}>{p.slides}</span>
                    </Link>
                  </li>
                ))}
                <li><button className="tree-add" onClick={() => setDialog({ presentationIn: n.section.folder })}>+ New presentation</button></li>
                <li><button className="tree-add" onClick={() => setDialog({ storyIn: n.section.folder })} data-testid={`tree-new-story-${n.section.folder}`}>+ New story</button></li>
              </ul>
            </li>
          ))}
        </ul>
        <button className="tree-add tree-add-section" onClick={() => setDialog("new-section")}>+ New section</button>
      </nav>
      <main className="proj-main">{main}</main>
      {dialog === "new-root" && <NewRoot onClose={() => setDialog(null)} />}
      {dialog === "new-section" && <NewNumbered kind="section" onClose={() => setDialog(null)} />}
      {typeof dialog === "object" && dialog && "presentationIn" in dialog && <NewNumbered kind="presentation" section={dialog.presentationIn} onClose={() => setDialog(null)} />}
      {typeof dialog === "object" && dialog && "storyIn" in dialog && <NewStory section={dialog.storyIn} onClose={() => setDialog(null)} />}
    </div>
  );
}

function NotFound({ what, back = "/project" }: { what: string; back?: string }) {
  return <div className="notice">{what} is not in this project (it may have been moved or deleted). <Link to={back}>Go back</Link></div>;
}

// ---- a story and its presentation: one box ----

type SectionPresentation = SectionNode["presentations"][number];
interface Item { name: string; nn: number; title: string; story?: StoryInfo; presentation?: SectionPresentation }

/** A story and the presentation built from it share one name, so they are one item; one without the other is still an item. In number order. */
function sectionItems(presentations: SectionPresentation[], stories: StoryInfo[]): Item[] {
  const out = new Map<string, Item>();
  for (const p of presentations) out.set(p.folder, { name: p.folder, nn: p.nn, title: p.title, presentation: p });
  for (const st of stories) { const cur = out.get(st.name); out.set(st.name, { name: st.name, nn: st.nn, title: st.title, ...(cur ? { presentation: cur.presentation } : {}), story: st }); }
  return [...out.values()].sort((x, y) => x.nn - y.nn || x.name.localeCompare(y.name));
}

function ItemBox({ folder, item, where }: { folder: string; item: Item; where?: string }) {
  return (
    <div className="card item-card" data-testid={`item-${item.name}`}>
      <span className="nn">{pad(item.nn)}{where ? <span className="item-where"> · {where}</span> : null}</span>
      <span className="card-title">{item.title}</span>
      <span className="card-meta">
        {item.presentation ? plural(item.presentation.slides, "slide") : "Not built yet"}
        {item.story ? "" : " · no story"}
      </span>
      <span className="item-actions">
        {item.story ? <Link className="button" to={`/story/${enc(folder)}/${enc(item.name)}`} data-testid={`open-story-${item.name}`}>Open story</Link> : <span className="button disabled" aria-disabled="true" title="This presentation has no story file">Open story</span>}
        {item.presentation ? <Link className="button primary" to={`/project/${enc(folder)}/${enc(item.presentation.folder)}`} data-testid={`open-presentation-${item.name}`}>Open presentation</Link> : <span className="button disabled" aria-disabled="true" title="Build the presentation from the story first">Open presentation</span>}
      </span>
    </div>
  );
}

// ---- project home ----

function ProjectHome({ tree, onNewSection }: { tree: SectionNode[]; onNewSection: () => void }) {
  const { project, others, saveProject, rootName } = useProject();
  const [meta, setMeta] = useState<ProjectMeta | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (project) setMeta({ title: project.title, description: project.description, notes: project.notes, tags: project.tags }); }, [project]);
  const boxes = tree.flatMap((n) => sectionItems(n.presentations, n.stories ?? []).map((item) => ({ folder: n.section.folder, where: n.section.title, item })));
  if (!project || !meta) return <div>Loading…</div>;
  const dirty = !project.exists || meta.title !== project.title || meta.description !== project.description || meta.notes !== project.notes || meta.tags.join("|") !== project.tags.join("|");
  const set = (patch: Partial<ProjectMeta>) => { setMeta({ ...meta, ...patch }); setMsg(null); };
  const save = async () => setMsg(await saveProject({ ...meta, ...(project.images ? { images: project.images } : {}) }));
  return (
    <div className="project-home" data-testid="project-home">
      <h2>{project.title}</h2>
      <div className="form">
        <label>Name<input value={meta.title} onChange={(e) => set({ title: e.target.value })} aria-label="Project title" /></label>
        <label>Description<input value={meta.description} onChange={(e) => set({ description: e.target.value })} aria-label="Project description" placeholder="One line about this project" /></label>
        <TagsField tags={meta.tags} onChange={(tags) => set({ tags })} label="Project tags" />
        <label>Notes<textarea rows={3} value={meta.notes} onChange={(e) => set({ notes: e.target.value })} aria-label="Project notes" placeholder="Anything worth keeping with the project." /></label>
        {msg && <div className="error" role="alert">{msg}</div>}
        <div className="row">
          <button className="primary" disabled={!dirty} onClick={() => void save()}>{project.exists ? "Save project" : "Create project.yaml"}</button>
          <span className="hint">{project.exists ? <>Saved as <code>{rootName}/project.yaml</code>.</> : <>This folder has no <code>project.yaml</code> yet. Saving adds one.</>}</span>
        </div>
      </div>
      <p className="hint" data-testid="images-status">
        Shared images: {project.images ? <><strong>{project.images}</strong> · <Link to="/images">Browse</Link></> : <>none connected. <Link to="/images">Connect an image folder</Link></>}
      </p>
      <div className="list-head">
        <h3>Stories and presentations</h3>
        <button onClick={onNewSection} data-testid="new-section">+ New section</button>
      </div>
      {tree.length === 0 ? (
        <div className="empty-state small" data-testid="project-empty">
          <p>No sections yet. A section is a folder named like <code>01-Sales</code>; stories and presentations go inside it.</p>
          <button className="primary" onClick={onNewSection}>Create the first section</button>
        </div>
      ) : boxes.length === 0 ? (
        <div className="empty-state small" data-testid="project-no-items"><p>No stories or presentations yet. Add a story or a presentation to a section in the panel on the left.</p></div>
      ) : (
        <ul className="cards" data-testid="project-items">
          {boxes.map((b) => (
            <li key={`${b.folder}/${b.item.name}`}>
              <ItemBox folder={b.folder} item={b.item} where={tree.length > 1 ? b.where : undefined} />
              {b.item.presentation && <TagChips tags={b.item.presentation.tags} />}
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && <p className="hint">Not shown, because the name does not start with two digits and a hyphen: {others.map((o) => <code key={o}>{o}</code>).reduce<ReactNode[]>((a, x, i) => (i ? [...a, ", ", x] : [x]), [])}.</p>}
    </div>
  );
}

// ---- section ----

function SectionView({ node, onNewPresentation }: { node: SectionNode; onNewPresentation: () => void }) {
  const { repo, saveSection, removeSection } = useProject();
  const navigate = useNavigate();
  const folder = node.section.folder;
  const [meta, setMeta] = useState<SectionMeta | null>(null);
  const [saved, setSaved] = useState<SectionMeta | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [stories, setStories] = useState<StoryInfo[]>([]);
  const [newStory, setNewStory] = useState(false);
  const loadStories = useCallback(async () => { if (repo) setStories(await repo.listStories(folder).catch(() => [])); }, [repo, folder]);
  useEffect(() => { void loadStories(); }, [loadStories, node.presentations.length]);

  useEffect(() => {
    let dead = false;
    void repo?.readSection(folder).then((m) => { if (!dead) { setMeta(m); setSaved(m); } });
    return () => { dead = true; };
  }, [repo, folder]);

  const items = sectionItems(node.presentations, stories);

  if (!meta || !saved) return <div>Loading…</div>;
  const dirty = JSON.stringify(meta) !== JSON.stringify(saved);
  const set = (patch: Partial<SectionMeta>) => { setMeta({ ...meta, ...patch }); setMsg(null); };
  const save = async () => {
    const err = await saveSection(folder, meta);
    if (err) setMsg(err);
    else setSaved(meta);
  };
  return (
    <div className="section-view">
      <p className="crumb"><Link to="/project">Project</Link> / <span className="nn">{pad(node.section.nn)}</span> {folder}</p>
      <h2>{saved.title}</h2>
      <div className="row section-actions">
        <button className="primary" onClick={() => setNewStory(true)} data-testid="section-new-story">+ New story</button>
        <button onClick={onNewPresentation}>+ New presentation</button>
        <span className="hint">{plural(stories.length, "story", "stories")} and {plural(node.presentations.length, "presentation")} below.</span>
      </div>
      <div className="form">
        <label>Name<input value={meta.title} onChange={(e) => set({ title: e.target.value })} aria-label="Section title" /></label>
        <label>Description<input value={meta.description} onChange={(e) => set({ description: e.target.value })} aria-label="Section description" placeholder="One line about this section" /></label>
        <TagsField tags={meta.tags} onChange={(tags) => set({ tags })} label="Section tags" />
        <label>Notes<textarea rows={4} value={meta.notes} onChange={(e) => set({ notes: e.target.value })} aria-label="Section notes" placeholder="Anything worth keeping with the section. It is saved in section.md." /></label>
        {msg && <div className="error" role="alert">{msg}</div>}
        <div className="row"><button className="primary" disabled={!dirty} onClick={() => void save()}>Save section</button><span className="hint">Saved as <code>{folder}/section.md</code>. The folder name and number do not change.</span></div>
      </div>
      <div className="list-head">
        <h3>Stories and presentations</h3>
        <span className="list-head-actions">
          <button onClick={() => setNewStory(true)} data-testid="new-story">+ New story</button>
          <button onClick={onNewPresentation} data-testid="new-presentation">+ New presentation</button>
        </span>
      </div>
      {items.length === 0 ? (
        <div className="empty-state small"><p>Nothing in this section yet. A story describes a presentation (title, episode, scenes) for the AI to build; a presentation holds its slides.</p></div>
      ) : (
        <ul className="cards" data-testid="section-items">
          {items.map((it) => (
            <li key={it.name}>
              <ItemBox folder={folder} item={it} />
              {it.presentation && <TagChips tags={it.presentation.tags} />}
            </li>
          ))}
        </ul>
      )}
      {newStory && <NewStory section={folder} onClose={() => setNewStory(false)} />}
      <div className="danger-zone"><button className="danger" onClick={() => setDeleting(true)}>Delete section…</button></div>
      {deleting && (
        <Modal title={`Delete section "${saved.title}"?`} onClose={() => setDeleting(false)}>
          <p>This permanently deletes the folder <code>{folder}</code> with {plural(node.presentations.length, "presentation")} and all their slides. They are not moved to the trash.</p>
          <div className="buttons">
            <button onClick={() => setDeleting(false)}>Cancel</button>
            <button className="danger" onClick={() => void removeSection(folder).then(() => navigate("/project"))}>Delete permanently</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---- presentation: the slide list ----

function PresentationView({ node, presentation }: { node: SectionNode; presentation: string }) {
  const { repo, removePresentation, refresh } = useProject();
  const navigate = useNavigate();
  const section = node.section.folder;
  const info = node.presentations.find((p) => p.folder === presentation)!;
  const [slides, setSlides] = useState<SlideList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteSlide, setDeleteSlide] = useState<string | null>(null);
  const [tagSlide, setTagSlide] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!repo) return;
    try {
      setSlides(await repo.slides(section, presentation));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [repo, section, presentation]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = async (e: DragEndEvent) => {
    if (!slides || !repo || !e.over || e.active.id === e.over.id) return;
    const order = moveItem(slides.names, slides.names.indexOf(String(e.active.id)), slides.names.indexOf(String(e.over.id)));
    const byName = new Map(slides.entries.map((x) => [x.name, x]));
    setSlides({ names: order, entries: order.map((n) => byName.get(n)!) }); // the list moves at once; the file follows
    try {
      await repo.writeOrder(section, presentation, order);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      void load();
    }
  };

  const slideBase = `/p/${enc(section)}/${enc(presentation)}`;
  const first = slides?.entries[0];
  const firstOk = !!first && first.status === "ok" && first.groupCount > 0;
  return (
    <div className="pres-view">
      <p className="crumb"><Link to="/project">Project</Link> / <Link to={`/project/${enc(section)}`}>{node.section.title}</Link> / <span className="nn">{pad(info.nn)}</span> {info.title}</p>
      <div className="pres-head">
        <h2>{info.title}</h2>
        <div className="row">
          {node.stories.some((s) => s.name === presentation) && <Link to={`/story/${enc(section)}/${enc(presentation)}`} className="button" data-testid="open-story">Open story</Link>}
          <button className="primary" disabled={!firstOk} title={firstOk ? "Open the presenter screen on the first slide" : "The first slide needs groups before it can be presented"} onClick={() => first && navigate(`${slideBase}/control/${enc(first.name)}`)}>Present ▶</button>
          <button onClick={() => setCreating(true)} data-testid="new-slide">+ New slide</button>
        </div>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      <PresentationMetaForm key={presentation} section={section} folder={presentation} />
      {!slides ? (
        <div>Loading…</div>
      ) : slides.entries.length === 0 ? (
        <div className="empty-state" data-testid="slides-empty">
          <h3>No slides yet</h3>
          <p>A slide is one diagram with its groups, narration and props. Add one, then add more and drag them into the order you present them.</p>
          <button className="primary" onClick={() => setCreating(true)}>Create the first slide</button>
        </div>
      ) : (
        <>
          <p className="hint">Drag the handle to change the order the slides are presented in.</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onDragEnd(e)}>
            <SortableContext items={slides.names} strategy={verticalListSortingStrategy}>
              <ol className="slides" data-testid="slides">
                {slides.entries.map((e, i) => (
                  <SlideRow
                    key={e.name}
                    index={i}
                    entry={e}
                    section={section}
                    presentation={presentation}
                    onEdit={() => navigate(`${slideBase}/setup/${enc(e.name)}`)}
                    onPresent={() => navigate(`${slideBase}/control/${enc(e.name)}`)}
                    onDelete={() => setDeleteSlide(e.name)}
                    onTags={() => setTagSlide(e.name)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </>
      )}
      <div className="danger-zone"><button className="danger" onClick={() => setDeleting(true)}>Delete presentation…</button></div>
      {creating && repo && <NewSlide section={section} presentation={presentation} existing={slides?.names ?? []} onClose={() => setCreating(false)} onCreated={(name) => { setCreating(false); void refresh(); navigate(`${slideBase}/setup/${enc(name)}`); }} />}
      {tagSlide && <SlideTagsModal section={section} presentation={presentation} name={tagSlide} onClose={() => setTagSlide(null)} onSaved={() => { setTagSlide(null); void load(); }} />}
      {deleteSlide && (
        <Modal title={`Delete slide "${deleteSlide}"?`} onClose={() => setDeleteSlide(null)}>
          <p>This permanently deletes the slide's diagram and <code>{deleteSlide}.json</code> from <code>{presentation}</code>. They are not moved to the trash.</p>
          <div className="buttons">
            <button onClick={() => setDeleteSlide(null)}>Cancel</button>
            <button className="danger" onClick={() => void repo?.deleteSlide(section, presentation, deleteSlide).then(() => { setDeleteSlide(null); void load(); void refresh(); })}>Delete permanently</button>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal title={`Delete presentation "${info.title}"?`} onClose={() => setDeleting(false)}>
          <p>This permanently deletes the folder <code>{presentation}</code> with {plural(info.slides, "slide")}. They are not moved to the trash.</p>
          <div className="buttons">
            <button onClick={() => setDeleting(false)}>Cancel</button>
            <button className="danger" onClick={() => void removePresentation(section, presentation).then(() => navigate(`/project/${enc(section)}`))}>Delete permanently</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SlideRow({ index, entry, section, presentation, onEdit, onPresent, onDelete, onTags }: { index: number; section: string; presentation: string; entry: SlideList["entries"][number]; onEdit(): void; onPresent(): void; onDelete(): void; onTags(): void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.name });
  const openable = entry.status === "ok" || entry.status === "no-metadata";
  const thumb = useThumbnail(section, presentation, entry);
  const status = entry.status === "ok" ? plural(entry.groupCount, "group") : entry.status === "no-metadata" ? "No groups yet" : entry.message ?? "Cannot be opened";
  return (
    <li ref={setNodeRef} className={`slide${isDragging ? " dragging" : ""}`} style={{ transform: CSS.Transform.toString(transform), transition }} data-testid="slide-row" data-name={entry.name}>
      <button className="handle" aria-label={`Move slide ${entry.name}`} title="Drag to reorder (or press Space, then the arrow keys)" {...attributes} {...listeners}>⠿</button>
      <span className="slide-num">{index + 1}</span>
      <span className="slide-thumb" data-testid="slide-thumb">{thumb ? <ThumbZoom url={thumb} name={entry.name} /> : null}</span>
      <span className="slide-name">{entry.name}{entry.walkthrough && <span className="wt-badge" data-testid="walkthrough-badge">Walkthrough</span>}<small>{entry.source === "svg" ? "SVG" : "Mermaid"}</small><TagChips tags={entry.tags ?? []} /></span>
      <span className={`slide-status${entry.status === "ok" ? "" : " warn"}`}>{status}</span>
      <span className="slide-actions">
        <button disabled={!openable} title={openable ? undefined : entry.message} onClick={onEdit}>Edit</button>
        <button disabled={entry.status !== "ok"} onClick={onTags} aria-label={`Tags for slide ${entry.name}`}>Tags</button>
        <button disabled={entry.status !== "ok" || entry.groupCount === 0} title={entry.groupCount === 0 ? "Create groups in the editor first" : undefined} onClick={onPresent}>Present</button>
        <button className="danger" aria-label={`Delete slide ${entry.name}`} onClick={onDelete}>Delete</button>
      </span>
    </li>
  );
}

/** The presentation's own metadata, kept in its folder as `presentation.yaml`. */
function PresentationMetaForm({ section, folder }: { section: string; folder: string }) {
  const { repo, savePresentation } = useProject();
  const styleLib = useStyles();
  const [meta, setMeta] = useState<ProjectMeta | null>(null);
  const [saved, setSaved] = useState<ProjectMeta | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void repo?.readPresentation(section, folder).then((m) => { if (!dead) { setMeta(m); setSaved(m); } });
    return () => { dead = true; };
  }, [repo, section, folder]);
  if (!meta || !saved) return null;
  const dirty = JSON.stringify(meta) !== JSON.stringify(saved);
  const set = (patch: Partial<ProjectMeta>) => { setMeta({ ...meta, ...patch }); setMsg(null); };
  const save = async () => {
    const err = await savePresentation(section, folder, meta);
    if (err) setMsg(err);
    else setSaved(meta);
  };
  return (
    <details className="pres-meta" data-testid="presentation-meta" open={dirty || undefined}>
      <summary>Details{saved.tags.length > 0 && <TagChips tags={saved.tags} />}{saved.description && <span className="hint"> {saved.description}</span>}</summary>
      <div className="form">
        <label>Name<input value={meta.title} onChange={(e) => set({ title: e.target.value })} aria-label="Presentation title" /></label>
        <label>Description<input value={meta.description} onChange={(e) => set({ description: e.target.value })} aria-label="Presentation description" placeholder="One line about this presentation" /></label>
        <TagsField tags={meta.tags} onChange={(tags) => set({ tags })} label="Presentation tags" />
        <label>Diagram style<StylePicker label="Presentation diagram style" value={meta.style ?? "none"} project={styleLib.project} onChange={(v) => set({ style: v === "none" ? undefined : v })} /></label>
        <label>Notes<textarea rows={3} value={meta.notes} onChange={(e) => set({ notes: e.target.value })} aria-label="Presentation notes" /></label>
        {msg && <div className="error" role="alert">{msg}</div>}
        <div className="row"><button className="primary" disabled={!dirty} onClick={() => void save()}>Save details</button><span className="hint">Saved as <code>{folder}/presentation.yaml</code>.</span></div>
      </div>
    </details>
  );
}

function SlideTagsModal({ section, presentation, name, onClose, onSaved }: { section: string; presentation: string; name: string; onClose: () => void; onSaved: () => void }) {
  const { repo, saveSlideTags } = useProject();
  const [tags, setTags] = useState<string[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void repo?.slideRepo(section, presentation).then((r) => r.get(name)).then((l) => setTags(l.presentation.meta.tags ?? []), (e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, [repo, section, presentation, name]);
  return (
    <Modal title={`Tags for "${name}"`} onClose={onClose}>
      {tags && <TagsField tags={tags} onChange={setTags} label="Slide tags" />}
      <p className="hint">Keywords the search finds this slide by. They are saved in <code>{name}.json</code>.</p>
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!tags} onClick={() => void saveSlideTags(section, presentation, name, tags ?? []).then((e) => (e ? setMsg(e) : onSaved()))}>Save tags</button>
      </div>
    </Modal>
  );
}

// ---- search ----

const LEVEL: Record<SearchEntry["level"], string> = { project: "Project", section: "Section", presentation: "Presentation", slide: "Slide", image: "Image" };

function SearchResults({ q }: { q: string }) {
  const { searchIndex } = useProject();
  const [all, setAll] = useState<SearchEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void searchIndex().then((e) => { if (!dead) setAll(e); }, (e) => { if (!dead) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { dead = true; };
  }, [searchIndex]);
  if (err) return <div className="error" role="alert">{err}</div>;
  if (!all) return <div>Searching…</div>;
  const hits = searchEntries(all, q);
  return (
    <div className="search-results" data-testid="search-results">
      <h2>{plural(hits.length, "result")} for “{q.trim()}”</h2>
      {hits.length === 0 ? (
        <div className="empty-state small"><p>Nothing matches. Search looks at names, descriptions, tags, notes, group names and narration, and every word must match.</p><Link to="/project">Clear the search</Link></div>
      ) : (
        <ul className="hits">
          {hits.map((h, i) => (
            <li key={`${h.to}-${i}`} data-testid="search-hit">
              <Link to={h.to} className="hit">
                <span className={`hit-level ${h.level}`}>{LEVEL[h.level]}</span>
                <span className="hit-title">{h.title}</span>
                {h.level !== "project" && <span className="hit-where">{h.where}</span>}
                {h.description && <span className="hit-text">{h.description}</span>}
              </Link>
              <TagChips tags={h.tags} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- dialogs ----

function NewRoot({ onClose }: { onClose: () => void }) {
  const createRoot = useProject((s) => s.createRoot);
  const [name, setName] = useState("My presentations");
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async () => {
    const r = await createRoot(name);
    if (r === null) onClose();
    else if (r) setMsg(r);
  };
  return (
    <Modal title="Create a new project folder" onClose={onClose}>
      <label>Folder name<input autoFocus value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Project folder name" /></label>
      <p className="hint">Next you choose where to put it. The folder is created there and becomes your project.</p>
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!name.trim()} onClick={() => void submit()}>Choose location…</button>
      </div>
    </Modal>
  );
}

/** A section or a presentation: a name and a two-digit number (the next one in sequence, or the user's own, never one a sibling has). */
function NewNumbered({ kind, section, onClose }: { kind: "section" | "presentation"; section?: string; onClose: () => void }) {
  const { tree, addSection, addPresentation } = useProject();
  const navigate = useNavigate();
  const siblings = kind === "section" ? tree.map((n) => parseFolder(n.section.folder)!) : (tree.find((n) => n.section.folder === section)?.presentations ?? []).map((p) => parseFolder(p.folder)!);
  const suggested = nextNumber(siblings.map((s) => s.nn)) ?? 0;
  const [title, setTitle] = useState("");
  const [num, setNum] = useState(String(suggested));
  const [serverMsg, setServerMsg] = useState<string | null>(null);
  const nn = num.trim() === "" ? NaN : Number(num);
  const titleMsg = title ? validateTitle(title) : null;
  const numMsg = validateNumber(nn, siblings);
  const label = kind === "section" ? "Section" : "Presentation";
  const ready = title.trim() !== "" && !titleMsg && !numMsg;
  const submit = async () => {
    if (!ready) return;
    const r = kind === "section" ? await addSection(title, nn) : await addPresentation(section!, title, nn);
    if (r.error) return setServerMsg(r.error);
    onClose();
    if (kind === "section") navigate(`/project/${enc(r.folder!)}`);
    else navigate(`/project/${enc(section!)}/${enc(r.folder!)}`);
  };
  return (
    <Modal title={`New ${kind}`} onClose={onClose}>
      <label>{label} name<input autoFocus value={title} onChange={(e) => { setTitle(e.target.value); setServerMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label={`${label} name`} /></label>
      {titleMsg && <div className="error" role="alert">{titleMsg}</div>}
      <label>Number<input type="number" min={0} max={99} value={num} onChange={(e) => { setNum(e.target.value); setServerMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label={`${label} number`} /></label>
      <p className="hint">Two digits. The next free number is filled in; type another to put it somewhere else. No two {kind === "section" ? "sections" : "presentations in a section"} share a number.</p>
      {numMsg && <div className="error" role="alert">{numMsg}</div>}
      {ready && <p className="preview">Folder: <code>{folderName(nn, title)}</code></p>}
      <div className="msg" role="alert">{serverMsg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={() => void submit()}>Create</button>
      </div>
    </Modal>
  );
}

function NewStory({ section, onClose }: { section: string; onClose: () => void }) {
  const { repo } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const bad = title ? validateTitle(title) : null;
  const ready = title.trim() !== "" && !bad;
  const submit = async () => {
    if (!ready || !repo) return;
    try {
      const name = await repo.createStory(section, title);
      await useProject.getState().refresh(); // the sidebar lists stories too
      onClose();
      navigate(`/story/${enc(section)}/${enc(name)}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Modal title="New story" onClose={onClose}>
      <label>Story title<input autoFocus value={title} onChange={(e) => { setTitle(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Story title" /></label>
      {bad && <div className="error" role="alert">{bad}</div>}
      <p className="hint">The story file gets the next free number in this section. The presentation built from it has the same name.</p>
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={() => void submit()}>Create</button>
      </div>
    </Modal>
  );
}

function PickThumb({ folder, title }: { folder: string; title: string }) {
  const url = useTemplateThumbnail(folder);
  return <span className="tpl-pick-thumb" data-testid="template-pick-thumb">{url ? <img src={url} alt={`Thumbnail of ${title}`} /> : null}</span>;
}

function NewSlide({ section, presentation, existing, onClose, onCreated }: { section: string; presentation: string; existing: string[]; onClose: () => void; onCreated: (name: string) => void }) {
  const repo = useProject((s) => s.repo)!;
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SourceKind | "template">("mermaid");
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [tpl, setTpl] = useState("");
  const [tplQuery, setTplQuery] = useState("");
  const shown = searchTemplates(templates, tplQuery);
  // the chosen template follows the search: if it drops out of the results, the best match is chosen
  useEffect(() => { if (shown.length > 0 && !shown.some((t) => t.folder === tpl)) setTpl(shown[0].folder); }, [shown.map((t) => t.folder).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void repo.listTemplates().then((l) => { const ok = l.filter((t) => !t.problem); setTemplates(ok); setTpl((cur) => cur || ok[0]?.folder || ""); }); }, [repo]);
  const [svg, setSvg] = useState("");
  const [svgMsg, setSvgMsg] = useState<string | null>(null);
  const [serverMsg, setServerMsg] = useState<string | null>(null);
  const nameMsg = !name ? null : validateName(name) ?? (name.toLowerCase() === RESERVED_SLIDE ? `"${name}" is used by the presentation folder itself.` : existing.some((n) => sameName(n, name)) ? `"${name}" already exists in this presentation.` : null);
  const changeSvg = (text: string) => {
    setSvg(text);
    if (!text.trim()) return setSvgMsg(null);
    try { sanitizeSvg(text); setSvgMsg(null); } catch (e) { setSvgMsg(e instanceof Error ? e.message : String(e)); }
  };
  const chooseFile = async (f: File | undefined) => {
    if (!f) return;
    changeSvg(await f.text());
    if (!name) {
      const base = f.name.replace(/\.svg$/i, "").replace(/[^A-Za-z0-9 _.-]+/g, "-").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 100);
      if (base && !validateName(base)) setName(base);
    }
  };
  const svgReady = kind === "mermaid" || (kind === "template" ? !!tpl && shown.some((t) => t.folder === tpl) : svg.trim() !== "" && !svgMsg);
  const ready = name.trim() !== "" && !nameMsg && svgReady;
  const submit = async () => {
    if (!ready) return;
    try {
      if (kind === "template") { await ensureTemplateThumbnail(repo, tpl).catch(() => undefined); await repo.createSlideFromTemplate(section, presentation, name, tpl); }
      else await repo.createSlide(section, presentation, name, kind === "svg" ? { kind, source: svg } : undefined);
      onCreated(name);
    } catch (e) {
      setServerMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Modal title="New slide" onClose={onClose}>
      <label>Slide name<input autoFocus value={name} onChange={(e) => { setName(e.target.value); setServerMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Slide name" /></label>
      {nameMsg && <div className="error" role="alert">{nameMsg}</div>}
      <fieldset className="kind">
        <legend>Diagram</legend>
        <label><input type="radio" name="slide-kind" checked={kind === "mermaid"} onChange={() => setKind("mermaid")} /> Mermaid flowchart (type or paste the text next)</label>
        <label><input type="radio" name="slide-kind" checked={kind === "svg"} onChange={() => setKind("svg")} /> SVG file (from any drawing tool)</label>
        <label><input type="radio" name="slide-kind" checked={kind === "template"} onChange={() => setKind("template")} data-testid="kind-template" /> From a template</label>
      </fieldset>
      {kind === "template" && (
        <div className="svg-import">
          {templates.length === 0 ? <p className="hint">This project has no templates yet. <Link to="/templates">Make one</Link>.</p> : (
            <>
              <label>Search templates<input type="search" value={tplQuery} onChange={(e) => setTplQuery(e.target.value)} aria-label="Search templates" placeholder="A type, a tag or a word, such as flow or timeline" /></label>
              <ul className="tpl-pick" role="radiogroup" aria-label="Template" data-testid="template-pick">
                {shown.map((t) => (
                  <li key={t.folder}>
                    <label className={tpl === t.folder ? "on" : ""}>
                      <input type="radio" name="tpl" checked={tpl === t.folder} onChange={() => setTpl(t.folder)} aria-label={t.title} />
                      <PickThumb folder={t.folder} title={t.title} />
                      <span className="card-title">{t.title}{t.type && <span className="tpl-type">{t.type}</span>}{t.extensions.length > 0 && <span className="tpl-ext" title="A slide made from this template can grow">Extensible</span>}{t.motionSteps > 0 && <span className="tpl-anim" title={`${t.motionSteps} of its steps have motion`}>Animated</span>}</span>
                      {t.description && <span className="card-text">{t.description}</span>}
                      {t.whenToUse.length > 0 && <ul className="tpl-when">{t.whenToUse.map((w, i) => <li key={i}>{w}</li>)}</ul>}
                      {t.tags.length > 0 && <span className="chips">{t.tags.map((x) => <span key={x} className="chip">{x}</span>)}</span>}
                    </label>
                  </li>
                ))}
              </ul>
              {shown.length === 0 && <p className="hint" role="status">No template matches "{tplQuery}". Clear the search to see all {templates.length}.</p>}
            </>
          )}
          <p className="hint">The slide starts with the template's background and elements. Every box and text can then be moved, reworded or deleted in the editor.</p>
        </div>
      )}
      {kind === "svg" && (
        <div className="svg-import">
          <label>SVG file<input type="file" accept=".svg,image/svg+xml" onChange={(e) => void chooseFile(e.target.files?.[0])} /></label>
          <label>or paste the SVG text<textarea rows={4} spellCheck={false} value={svg} onChange={(e) => changeSvg(e.target.value)} aria-label="SVG text" /></label>
          {svgMsg && <div className="error" role="alert">{svgMsg}</div>}
        </div>
      )}
      <div className="msg" role="alert">{serverMsg}</div>
      <div className="buttons">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!ready} onClick={() => void submit()}>Create</button>
      </div>
    </Modal>
  );
}

