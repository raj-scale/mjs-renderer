import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { checkAsset } from "../storage/assets";
import { MAX_PROP_TEXT } from "../model/effects";
import { useTemplateThumbnail } from "./useTemplateThumbnail";
import { animatedSteps, extendText, extensionsOf, isAnimated, isExtensible, newElementId, TEMPLATE_TYPES, TRANSPARENT, templateFolderName, withExtendText, type Template, type TemplateElement } from "../model/template";
import { validateTitle } from "../model/project";
import { useProject } from "../storage/projectStore";
import type { TemplateInfo } from "../storage/project";
import { Modal } from "./Modal";
import { ThemeToggle } from "./ThemeToggle";
import { TagChips, TagsField } from "./tags";
import { TemplatePreview } from "./TemplatePreview";
import { useTemplateAssets } from "./useTemplateAssets";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Templates (Phase 52): ready-made layouts kept in the project's `templates/` folder. The list shows each one; opening one edits it. A new slide can start
 * from any of them (New slide > From a template).
 */
export function TemplatesPage() {
  const { folder } = useParams();
  const { phase, repo, rootName, init } = useProject();
  const [list, setList] = useState<TemplateInfo[] | null>(null);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  useEffect(() => { void init(); }, [init]);
  const load = useCallback(async () => { if (repo) setList(await repo.listTemplates()); }, [repo]);
  useEffect(() => { void load(); }, [load]);

  let main;
  if (phase === "loading") main = <div>Loading…</div>;
  else if (phase !== "ready") main = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else if (!list) main = <div>Loading…</div>;
  else if (folder) main = <TemplateEditor key={folder} folder={folder} onChanged={load} />;
  else if (list.length === 0) {
    main = (
      <div className="empty-state" data-testid="templates-empty">
        <h2>No templates yet</h2>
        <p>A template is a ready-made layout: a background with boxes, text and pictures. A new slide can start from it, and then every box can be moved, reworded or deleted.</p>
        <button className="primary" onClick={() => setCreating(true)}>Create the first template</button>
      </div>
    );
  } else main = <TemplateList list={list} />;

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The project folder">{rootName}</span>
        <Link to="/project" className="proj-link">← Project</Link>
        <span className="proj-spacer" />
        <ThemeToggle />
      </header>
      <nav className="proj-tree" aria-label="Templates">
        <ul>
          <li><Link to="/templates" className={`tree-section${!folder ? " on" : ""}`}><span className="tree-name">Templates</span></Link>
            <ul>
              {list?.map((t) => <li key={t.folder}><Link to={`/templates/${encodeURIComponent(t.folder)}`} className={`tree-pres${t.folder === folder ? " on" : ""}`}><span className="tree-name">{t.title}</span></Link></li>)}
              {phase === "ready" && <li><button className="tree-add" onClick={() => setCreating(true)}>+ New template</button></li>}
            </ul>
          </li>
        </ul>
      </nav>
      <main className="proj-main">{main}</main>
      {creating && repo && <NewTemplate onClose={() => setCreating(false)} onCreated={async (f) => { setCreating(false); await load(); navigate(`/templates/${encodeURIComponent(f)}`); }} />}
    </div>
  );
}

function TemplateList({ list }: { list: TemplateInfo[] }) {
  return (
    <div data-testid="template-list">
      <h2>Templates</h2>
      <ul className="cards tpl-cards">
        {list.map((t) => (
          <li key={t.folder}>
            <Link to={`/templates/${encodeURIComponent(t.folder)}`} className="card" data-testid="template-card">
              <TemplateThumb folder={t.folder} problem={t.problem} />
              <span className="card-title">{t.title}{t.group && <span className="tpl-type" data-testid="template-group">{t.group}</span>}{t.type && <span className="tpl-type" data-testid="template-type">{t.type}</span>}{t.extensions.length > 0 && <span className="tpl-ext" data-testid="template-extensible" title="A slide made from this template can grow">Extensible</span>}{t.motionSteps > 0 && <span className="tpl-anim" data-testid="template-animated" title={`${t.motionSteps} of its steps have motion`}>Animated</span>}</span>
              {t.problem ? <span className="card-text error-text">{t.problem}</span> : t.description && <span className="card-text">{t.description}</span>}
              <span className="card-meta">{plural(t.elements, "element")}{t.groups > 0 ? `, ${plural(t.groups, "step")}` : ""}</span>
              {t.extensions.length > 0 && <span className="card-meta tpl-adds" data-testid="template-adds">Can add: {t.extensions.map((x) => `${x.label.replace(/^Add (an? )?/i, "")} (up to ${x.room} more)`).join(", ")}</span>}
            </Link>
            <TagChips tags={t.tags} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The template's thumbnail, `thumbnail.png` in its folder. */
function TemplateThumb({ folder, problem }: { folder: string; problem?: string }) {
  const url = useTemplateThumbnail(folder, !problem);
  return <span className="tpl-thumb" data-testid="template-thumb">{url ? <img src={url} alt={`Thumbnail of ${folder}`} className="tpl-svg" /> : null}</span>;
}

const PRESETS = [
  { id: "slide", label: "Slide (wide)", w: 1280, h: 720 },
  { id: "portrait", label: "Infographic (tall)", w: 640, h: 1600 },
  { id: "square", label: "Square", w: 1000, h: 1000 },
] as const;

function NewTemplate({ onClose, onCreated }: { onClose: () => void; onCreated: (folder: string) => void }) {
  const repo = useProject((s) => s.repo)!;
  const [title, setTitle] = useState("");
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["id"]>("slide");
  const [background, setBackground] = useState("#ffffff");
  const [clear, setClear] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const bad = title ? validateTitle(title) : null;
  const folder = templateFolderName(title);
  const submit = async () => {
    if (!title.trim() || bad) return;
    const p = PRESETS.find((x) => x.id === preset)!;
    try {
      onCreated(await repo.createTemplate(title, { title, description: "", type: "", whenToUse: [], tags: [], canvas: { width: p.w, height: p.h, background: clear ? TRANSPARENT : background }, elements: {}, groups: {} }));
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Modal title="New template" onClose={onClose}>
      <label>Name (what it is for)<input autoFocus value={title} onChange={(e) => { setTitle(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Template name" placeholder="Timeline infographic" /></label>
      {bad && <div className="error" role="alert">{bad}</div>}
      <label>Size<select value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)} aria-label="Template size">{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}, {p.w} × {p.h}</option>)}</select></label>
      <label>Background<input type="color" value={background} disabled={clear} onChange={(e) => setBackground(e.target.value)} aria-label="Template background" /></label>
      <label className="inline"><input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} aria-label="Transparent background" /> Transparent (no background)</label>
      {folder && !bad && <p className="preview">Folder: <code>templates/{folder}</code></p>}
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons"><button onClick={onClose}>Cancel</button><button className="primary" disabled={!title.trim() || !!bad} onClick={() => void submit()}>Create</button></div>
    </Modal>
  );
}

// ---- the editor ----

type Patch = Record<string, unknown>;
const KIND_WORD: Record<TemplateElement["kind"], string> = { text: "Text", shape: "Box", image: "Image", line: "Line" };

function label(id: string, e: TemplateElement): string {
  if (e.kind === "text") return e.text.split("\n")[0]!.slice(0, 24) || "(empty text)";
  if (e.kind === "shape") return `${e.form === "ellipse" ? "Circle" : e.form === "rect" ? "Box" : e.form === "polygon" ? "Polygon" : e.form[0]!.toUpperCase() + e.form.slice(1)} ${id}`;
  if (e.kind === "image") return e.alt || e.asset;
  return `Line ${id}`;
}

function TemplateEditor({ folder, onChanged }: { folder: string; onChanged: () => Promise<void> }) {
  const { repo } = useProject();
  const navigate = useNavigate();
  const [t, setT] = useState<Template | null>(null);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, { bytes: Uint8Array; url: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void repo?.readTemplate(folder).then((x) => { setT(x); setSaved(JSON.stringify(x)); }, (e) => setError(e instanceof Error ? e.message : String(e)));
  }, [repo, folder]);
  const diskUrls = useTemplateAssets(repo, folder, t);
  const urls = useMemo(() => ({ ...diskUrls, ...Object.fromEntries(Object.entries(pending).map(([k, v]) => [k, v.url])) }), [diskUrls, pending]);
  const dirty = !!t && (JSON.stringify(t) !== saved || Object.keys(pending).length > 0);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const edit = useCallback((fn: (t: Template) => Template) => { setT((cur) => (cur ? fn(cur) : cur)); setMsg(null); }, []);
  const patchEl = (id: string, patch: Patch) => edit((cur) => ({ ...cur, elements: { ...cur.elements, [id]: { ...cur.elements[id]!, ...patch } as TemplateElement } }));

  // ---- dragging an element on the preview ----
  const drag = useRef<{ id: string; x0: number; y0: number; scale: number; start: TemplateElement } | null>(null);
  const grab = useCallback((id: string, e: PointerEvent, svg: SVGSVGElement) => {
    const ctm = svg.getScreenCTM();
    if (!ctm || e.button !== 0) return;
    setT((cur) => {
      if (cur) drag.current = { id, x0: e.clientX, y0: e.clientY, scale: ctm.a, start: cur.elements[id]! };
      return cur;
    });
    const move = (m: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = round((m.clientX - d.x0) / d.scale), dy = round((m.clientY - d.y0) / d.scale);
      const s = d.start;
      const next: TemplateElement = s.kind === "line" ? { ...s, points: s.points.map((v, i) => round(v + (i % 2 === 0 ? dx : dy))) } : { ...s, x: round(s.x + dx), y: round(s.y + dy) };
      setT((cur) => (cur ? { ...cur, elements: { ...cur.elements, [d.id]: next } } : cur));
    };
    const up = () => { drag.current = null; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }, []);

  if (error) return <div className="error" role="alert">{error} <Link to="/templates">Back to the templates</Link></div>;
  if (!t) return <div>Loading…</div>;
  const sel = selected ? t.elements[selected] : undefined;
  const ids = Object.keys(t.elements);

  const addElement = (kind: "text" | "box" | "circle" | "line") => {
    const { width: W, height: H } = t.canvas;
    const x = round(W * 0.1), y = round(H * 0.1);
    const stem = kind === "box" || kind === "circle" ? (kind === "box" ? "box" : "circle") : kind;
    const id = newElementId(t, stem);
    const el: TemplateElement =
      kind === "text" ? { kind: "text", x, y, text: "New text", fontSize: Math.max(12, Math.round(W / 18)), color: "#111827" }
      : kind === "box" ? { kind: "shape", form: "rect", x, y, w: round(W * 0.3), h: round(H * 0.15), fill: "#e5e7eb", radius: Math.round(W / 60) }
      : kind === "circle" ? { kind: "shape", form: "ellipse", x, y, w: round(Math.min(W, H) * 0.15), h: round(Math.min(W, H) * 0.15), fill: "#d1d5db" }
      : { kind: "line", points: [x, y, round(x + W * 0.25), y], color: "#111827", width: 3, arrow: true };
    edit((cur) => ({ ...cur, elements: { ...cur.elements, [id]: el } }));
    setSelected(id);
  };
  const addImage = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let name = file.name.replace(/[^A-Za-z0-9 _.-]+/g, "-").replace(/^[\s.-]+/, "").slice(-100) || "image.png";
    const bad = checkAsset(name, bytes);
    if (bad) return setMsg(`${file.name}: ${bad}`);
    const taken = new Set([...Object.keys(urls), ...Object.keys(pending)].map((n) => n.toLowerCase()));
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = name.replace(/(-\d+)?(\.[^.]+)$/, `-${n}$2`);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: file.type }));
    const size = await new Promise<{ w: number; h: number }>((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth || 100, h: i.naturalHeight || 100 }); i.onerror = () => res({ w: 100, h: 100 }); i.src = url; });
    const k = Math.min(1, (t.canvas.width * 0.25) / Math.max(size.w, size.h));
    const id = newElementId(t, "image");
    setPending((p) => ({ ...p, [name]: { bytes, url } }));
    edit((cur) => ({ ...cur, elements: { ...cur.elements, [id]: { kind: "image", asset: name, alt: "", x: round(cur.canvas.width * 0.1), y: round(cur.canvas.height * 0.1), w: Math.max(8, Math.round(size.w * k)), h: Math.max(8, Math.round(size.h * k)) } } }));
    setSelected(id);
  };
  const move = (id: string, d: -1 | 1) => edit((cur) => {
    const keys = Object.keys(cur.elements), i = keys.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= keys.length) return cur;
    [keys[i], keys[j]] = [keys[j]!, keys[i]!];
    return { ...cur, elements: Object.fromEntries(keys.map((k) => [k, cur.elements[k]!])) };
  });
  const remove = (id: string) => {
    edit((cur) => {
      const { [id]: _gone, ...rest } = cur.elements;
      return { ...cur, elements: rest, groups: Object.fromEntries(Object.entries(cur.groups).map(([g, v]) => [g, { ...v, elements: v.elements.filter((e) => e !== id) }])) };
    });
    setSelected(null);
  };
  const save = async () => {
    if (!repo) return;
    const bad = validateTitle(t.title);
    if (bad) return setMsg(bad);
    try {
      for (const [name, a] of Object.entries(pending)) await repo.writeTemplateAsset(folder, name, a.bytes);
      await repo.writeTemplate(folder, t);
      setSaved(JSON.stringify(t));
      setPending({});
      setMsg(null);
      await onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="tpl-editor" data-testid="template-editor">
      <p className="crumb"><Link to="/templates">Templates</Link> / <code>templates/{folder}</code>{isAnimated(t) && <span className="tpl-anim" data-testid="template-editor-animated" title="Its steps have motion; edit it in template.yaml, under each group's motion">Animated · {animatedSteps(t)} steps</span>}</p>
      <div className="pres-head">
        <h2>{t.title}</h2>
        <div className="row">
          <button className="primary" disabled={!dirty} onClick={() => void save()} data-testid="template-save">Save template</button>
          <button className="danger" onClick={() => setDeleting(true)}>Delete…</button>
        </div>
      </div>
      {msg && <div className="error" role="alert">{msg}</div>}
      <div className="tpl-grid">
        <div className="tpl-canvas">
          <TemplatePreview template={t} urls={urls} selected={selected} onPick={setSelected} onGrab={grab} className="tpl-svg big" />
          <p className="hint">Click an element to select it, drag to move it. Elements are drawn in list order, the first at the back.</p>
        </div>
        <div className="tpl-side">
          <details className="tpl-section" open>
            <summary>Details</summary>
            <div className="form">
              <label>Name<input value={t.title} onChange={(e) => edit((c) => ({ ...c, title: e.target.value }))} aria-label="Template title" /></label>
              <label>Description<input value={t.description} onChange={(e) => edit((c) => ({ ...c, description: e.target.value }))} aria-label="Template description" placeholder="What it is for" /></label>
              <label>Type<input list="tpl-types" value={t.type} onChange={(e) => edit((c) => ({ ...c, type: e.target.value }))} aria-label="Template type" placeholder="flow, timeline, list…" /></label>
              <datalist id="tpl-types">{TEMPLATE_TYPES.map((x) => <option key={x} value={x} />)}</datalist>
              <label>When to use it<textarea rows={3} value={t.whenToUse.join("\n")} onChange={(e) => edit((c) => ({ ...c, whenToUse: e.target.value.split("\n") }))} aria-label="When to use" placeholder="One suggestion per line, such as: Showing how something developed over time" /></label>
              <TagsField tags={t.tags} onChange={(tags) => edit((c) => ({ ...c, tags }))} label="Template tags" />
              <label>Background picture
                <select aria-label="Background picture" value={t.canvas.image ?? ""} onChange={(e) => edit((c) => ({ ...c, canvas: { ...c.canvas, image: e.target.value || undefined } }))}>
                  <option value="">None</option>
                  {[...new Set([...Object.keys(urls), ...(t.canvas.image ? [t.canvas.image] : [])])].sort().map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              {t.canvas.image && t.canvas.background === TRANSPARENT && <p className="hint">The picture is not drawn while the background is transparent.</p>}
              <div className="prop-row">
                <NumberField label="width" value={t.canvas.width} min={10} max={20000} onChange={(v) => edit((c) => ({ ...c, canvas: { ...c.canvas, width: v } }))} />
                <NumberField label="height" value={t.canvas.height} min={10} max={20000} onChange={(v) => edit((c) => ({ ...c, canvas: { ...c.canvas, height: v } }))} />
                <label className="prop-num">background<input type="color" aria-label="Canvas background" disabled={t.canvas.background === TRANSPARENT} value={t.canvas.background === TRANSPARENT ? "#ffffff" : t.canvas.background} onChange={(e) => edit((c) => ({ ...c, canvas: { ...c.canvas, background: e.target.value } }))} /></label>
                <label className="prop-num"><input type="checkbox" aria-label="Transparent background" checked={t.canvas.background === TRANSPARENT} onChange={(e) => edit((c) => ({ ...c, canvas: { ...c.canvas, background: e.target.checked ? TRANSPARENT : "#ffffff" } }))} /> transparent</label>
              </div>
            </div>
          </details>

          <details className="tpl-section" data-testid="template-extend-section">
            <summary>Extensions{isExtensible(t) ? ` (${extensionsOf(t).length})` : ""}</summary>
            <ExtendEditor template={t} onChange={(next) => edit(() => next)} />
          </details>

          <section className="tpl-section">
            <h3>Elements</h3>
            <div className="row tpl-add">
              <button onClick={() => addElement("text")} data-testid="tpl-add-text">+ Text</button>
              <button onClick={() => addElement("box")} data-testid="tpl-add-box">+ Box</button>
              <button onClick={() => addElement("circle")}>+ Circle</button>
              <button onClick={() => addElement("line")}>+ Line</button>
              <button onClick={() => fileInput.current?.click()}>+ Image…</button>
              <input ref={fileInput} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" data-testid="tpl-image-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addImage(f); }} />
            </div>
            {ids.length === 0 ? <p className="hint">No elements yet.</p> : (
              <ol className="tpl-elements" data-testid="tpl-elements">
                {ids.map((id, i) => (
                  <li key={id} className={id === selected ? "on" : ""}>
                    <button className="tpl-el" onClick={() => setSelected(id === selected ? null : id)} aria-pressed={id === selected} data-testid={`tpl-el-${id}`}><b>{KIND_WORD[t.elements[id]!.kind]}</b> {label(id, t.elements[id]!)}</button>
                    <button aria-label={`Move ${id} back`} disabled={i === 0} onClick={() => move(id, -1)}>↑</button>
                    <button aria-label={`Move ${id} forward`} disabled={i === ids.length - 1} onClick={() => move(id, 1)}>↓</button>
                    <button className="danger" aria-label={`Delete element ${id}`} onClick={() => remove(id)}>✕</button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {selected && sel && <ElementForm id={selected} el={sel} onPatch={(p) => patchEl(selected, p)} />}

          <StepsEditor t={t} edit={edit} />
        </div>
      </div>
      {deleting && (
        <Modal title={`Delete template "${t.title}"?`} onClose={() => setDeleting(false)}>
          <p>This permanently deletes the folder <code>templates/{folder}</code> and its images. Slides already made from it are not changed.</p>
          <div className="buttons">
            <button onClick={() => setDeleting(false)}>Cancel</button>
            <button className="danger" onClick={() => void repo?.deleteTemplate(folder).then(async () => { await onChanged(); navigate("/templates"); })}>Delete permanently</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NumberField({ label, value, min, max, onChange, step }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="prop-num">
      {label}
      <input type="number" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => { const n = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n); }} />
    </label>
  );
}

function ElementForm({ id, el, onPatch }: { id: string; el: TemplateElement; onPatch: (p: Patch) => void }) {
  const num = (field: string, value: number, min = -1e5, max = 1e5, step?: number) => <NumberField label={field} value={value} min={min} max={max} step={step} onChange={(v) => onPatch({ [field === "size" ? "fontSize" : field === "corner" ? "radius" : field]: v })} />;
  return (
    <section className="tpl-section" data-testid="tpl-element-form">
      <h3>{KIND_WORD[el.kind]} <code>{id}</code></h3>
      <div className="form">
        {el.kind === "text" && (
          <>
            <label>Text<textarea rows={3} maxLength={MAX_PROP_TEXT} value={el.text} aria-label="Element text" onChange={(e) => onPatch({ text: e.target.value })} /></label>
            <div className="prop-row">
              {num("size", el.fontSize, 4, 500)}
              <label className="prop-num">color<input type="color" aria-label="Text color" value={el.color} onChange={(e) => onPatch({ color: e.target.value })} /></label>
              <label className="prop-num"><input type="checkbox" checked={!!el.bold} onChange={(e) => onPatch({ bold: e.target.checked || undefined })} /> bold</label>
            </div>
            <div className="prop-row">
              <label className="prop-num">wrap width<input type="number" min={1} max={100000} placeholder="none" value={el.w ?? ""} aria-label="Wrap width" onChange={(e) => { const n = Number(e.target.value); onPatch(e.target.value === "" ? { w: undefined, align: undefined } : Number.isFinite(n) && n >= 1 ? { w: n } : {}); }} /></label>
              <label className="prop-num">align<select aria-label="Align" disabled={!el.w} value={el.align ?? "left"} onChange={(e) => onPatch({ align: e.target.value === "left" ? undefined : e.target.value })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
            </div>
          </>
        )}
        {el.kind === "shape" && (
          <div className="prop-row">
            <label className="prop-num">shape<select aria-label="Shape" value={el.form} onChange={(e) => onPatch({ form: e.target.value })}><option value="rect">Box</option><option value="ellipse">Circle</option><option value="triangle">Triangle</option><option value="diamond">Diamond</option><option value="chevron">Chevron</option>{el.form === "polygon" && <option value="polygon">Polygon</option>}</select></label>
            <label className="prop-num">fill<input type="color" aria-label="Fill" value={el.fill} onChange={(e) => onPatch({ fill: e.target.value })} /></label>
            {el.form === "rect" && num("corner", el.radius ?? 0, 0, 1e4)}
            <label className="prop-num"><input type="checkbox" checked={!!el.stroke} aria-label="Outline" onChange={(e) => onPatch({ stroke: e.target.checked ? "#111827" : undefined, strokeWidth: undefined })} /> outline</label>
            {el.stroke && <input type="color" aria-label="Outline color" value={el.stroke} onChange={(e) => onPatch({ stroke: e.target.value })} />}
            <label className="prop-num"><input type="checkbox" checked={!!el.shadow} aria-label="Shadow" onChange={(e) => onPatch({ shadow: e.target.checked ? { dx: 12, dy: 12, color: "#9ca3af" } : undefined })} /> shadow</label>
            {el.shadow && <input type="color" aria-label="Shadow color" value={el.shadow.color} onChange={(e) => onPatch({ shadow: { ...el.shadow!, color: e.target.value } })} />}
          </div>
        )}
        {el.kind === "image" && <label>Description (read by screen readers)<input maxLength={200} value={el.alt} aria-label="Image description" onChange={(e) => onPatch({ alt: e.target.value })} /></label>}
        {el.kind === "line" && (
          <>
            <div className="prop-row">
              <label className="prop-num">color<input type="color" aria-label="Line color" value={el.color} onChange={(e) => onPatch({ color: e.target.value })} /></label>
              {num("width", el.width, 0.5, 80, 0.5)}
              <label className="prop-num">style<select aria-label="Line style" value={el.dash ? (el.dash[0] < 1 ? "dotted" : "dashed") : "solid"} onChange={(e) => onPatch({ dash: e.target.value === "dotted" ? [0.1, 9] : e.target.value === "dashed" ? [12, 8] : undefined })}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></label>
              <label className="prop-num"><input type="checkbox" checked={!!el.smooth} aria-label="Curved line" onChange={(e) => onPatch({ smooth: e.target.checked || undefined })} /> curved</label>
              <label className="prop-num"><input type="checkbox" checked={!!el.arrow} aria-label="Arrowhead" onChange={(e) => onPatch({ arrow: e.target.checked || undefined })} /> arrowhead</label>
            </div>
            <label>Points (x,y pairs, a corner each)<input value={el.points.join(", ")} aria-label="Line points" onChange={(e) => { const v = e.target.value.split(/[\s,]+/).filter(Boolean).map(Number); if (v.length >= 4 && v.length % 2 === 0 && v.every(Number.isFinite)) onPatch({ points: v }); }} /></label>
          </>
        )}
        {el.kind !== "line" && (
          <div className="prop-row">
            {num("x", el.x)}
            {num("y", el.y)}
            {el.kind !== "text" && <>{num("w", el.w, 1)}{num("h", el.h, 1)}</>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Steps: groups of elements that appear together when the presenter moves on. Elements in no step are there from the start. */
function StepsEditor({ t, edit }: { t: Template; edit: (fn: (t: Template) => Template) => void }) {
  const ids = Object.keys(t.elements);
  const groups = Object.entries(t.groups);
  const setGroup = (gid: string, patch: Partial<Template["groups"][string]>) => edit((c) => ({ ...c, groups: { ...c.groups, [gid]: { ...c.groups[gid]!, ...patch } } }));
  const toggle = (gid: string, el: string, on: boolean) => edit((c) => ({
    ...c,
    groups: Object.fromEntries(Object.entries(c.groups).map(([g, v]) => [g, { ...v, elements: g === gid ? (on ? [...v.elements.filter((e) => e !== el), el] : v.elements.filter((e) => e !== el)) : v.elements.filter((e) => e !== el || !on) }])),
  }));
  const add = () => edit((c) => {
    let n = Object.keys(c.groups).length + 1, id = `step${n}`;
    while (id in c.groups) id = `step${++n}`;
    return { ...c, groups: { ...c.groups, [id]: { name: `Step ${n}`, notes: "", elements: [] } } };
  });
  return (
    <section className="tpl-section" data-testid="tpl-steps">
      <h3>Steps</h3>
      <p className="hint">Each step reveals its elements when the presenter moves on. Elements in no step are on screen from the start.</p>
      {groups.map(([gid, g]) => (
        <details key={gid} className="tpl-step" open>
          <summary>{g.name || gid} <span className="hint">{plural(g.elements.length, "element")}</span></summary>
          <div className="form">
            <label>Name<input value={g.name} aria-label={`Step name ${gid}`} onChange={(e) => setGroup(gid, { name: e.target.value })} /></label>
            <label>Narration<textarea rows={2} value={g.notes} aria-label={`Step narration ${gid}`} onChange={(e) => setGroup(gid, { notes: e.target.value })} /></label>
            <div className="tpl-checks">
              {ids.map((el) => <label key={el}><input type="checkbox" checked={g.elements.includes(el)} onChange={(e) => toggle(gid, el, e.target.checked)} aria-label={`${gid} includes ${el}`} /> {el}</label>)}
            </div>
            <button className="danger" onClick={() => edit((c) => { const { [gid]: _g, ...rest } = c.groups; return { ...c, groups: rest }; })}>Delete step</button>
          </div>
        </details>
      ))}
      <button onClick={add} data-testid="tpl-add-step">+ Add step</button>
    </section>
  );
}


const EXTEND_EXAMPLE = `stage:
  label: "Add a stage"
  unit: ["stage-6", "num-6"]     # the last part: a copy of it is added
  axis: x
  pitch: 280                     # distance from one unit to the next
  count: 6                       # how many the template has
  max: 8                         # the most there can be
  layout: fit                    # fit: units stay inside span; grow: the canvas gets longer
  span: [260, 1660]              # fit: where the first and last unit sit
  family: ["stage-1", "num-1"]   # fit: everything on the grid
  squeeze: ["name-1"]            # fit: what also gets narrower
  move: []                       # grow: what shifts along
  stretch: []                    # grow: what gets longer
  text:
    "num-6": "New"               # what the copy says
  renumber: ["num-6"]            # the number goes up by one
  step_name: "Stage {n}"
`;

/**
 * What a slide made from this template can add (Phase 51), as text. A valid change is applied at once; a mistake is explained under the box
 * and the template keeps its last good version.
 */
function ExtendEditor({ template, onChange }: { template: Template; onChange: (t: Template) => void }) {
  const [text, setText] = useState(() => extendText(template));
  const [problem, setProblem] = useState<string | null>(null);
  const change = (v: string) => {
    setText(v);
    try {
      onChange(withExtendText(template, v));
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="form">
      <p className="hint">A slide made from this template can be extended in the slide editor. Leave this empty if the layout cannot grow. Each entry names one thing to add; its <code>unit</code> is the last repeated part, and a copy of it becomes a step of its own.</p>
      <textarea rows={12} spellCheck={false} className="tpl-extend-text" aria-label="Extensions" value={text} placeholder={EXTEND_EXAMPLE} onChange={(e) => change(e.target.value)} />
      {problem ? <p className="error" role="alert" data-testid="extend-problem">{problem}</p> : isExtensible(template) && <p className="hint" data-testid="extend-ok">Valid: {extensionsOf(template).map(([id, x]) => `${id} (${x.label}, up to ${x.max - x.count} more)`).join("; ")}.</p>}
    </div>
  );
}
