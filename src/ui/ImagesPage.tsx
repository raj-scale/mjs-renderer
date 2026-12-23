import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { effectiveTags, validateImageName } from "../model/images";
import { useProject } from "../storage/projectStore";
import type { ImageFolder, ImageItem, ImageTree } from "../storage/images";
import { Modal } from "./Modal";
import { ThemeToggle } from "./ThemeToggle";
import { TagChips, TagsField } from "./tags";
import { useBlobUrl } from "./useBlobUrl";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The shared images (Phase 51): one folder of common images, such as icons, used by many projects. Sub-folders group them. The root
 * `images.yaml` describes the whole folder and its sub-folders and tags every image; each sub-folder's `images.yaml` describes only its own.
 */
export function ImagesPage() {
  const { phase, imagePhase, imageName, images, rootName, init, chooseImages, reconnectImages, error } = useProject();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [tree, setTree] = useState<ImageTree | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const folderName = params.get("folder");
  const imageFile = params.get("image");

  useEffect(() => { void init(); }, [init]);
  const load = useCallback(async () => {
    if (!images) return;
    try { setTree(await images.load()); setMsg(null); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  }, [images]);
  useEffect(() => { void load(); }, [load]);

  const folder = tree?.folders.find((f) => f.name === folderName);
  const open = folder?.images.find((i) => i.file === imageFile);

  let main;
  if (phase === "loading") main = <div>Loading…</div>;
  else if (phase !== "ready") main = <div className="notice">Open a project first. <Link to="/project">Go to the project screen</Link></div>;
  else if (imagePhase === "none") {
    main = (
      <div className="empty-state" data-testid="images-connect">
        <h2>Connect the shared image folder</h2>
        <p>One folder of common images, such as icons, that any project can use. Choose it once for <strong>{rootName}</strong>. Sub-folders group the images, and a small <code>images.yaml</code> in each holds their descriptions and tags.</p>
        <button className="primary" onClick={() => void chooseImages()}>Choose image folder…</button>
      </div>
    );
  } else if (imagePhase === "needs-permission") {
    main = (
      <div className="empty-state">
        <h2>Reconnect to {imageName}</h2>
        <p>The browser needs your permission to open the image folder again.</p>
        <button className="primary" onClick={() => void reconnectImages()}>Reconnect</button>
      </div>
    );
  } else if (!tree) main = <div>Loading…</div>;
  else if (folder) main = <FolderView key={folder.name} tree={tree} folder={folder} open={open} onChanged={load} onOpen={(f) => setParams({ folder: folder.name, ...(f ? { image: f } : {}) })} />;
  else if (folderName) main = <div className="notice">The folder "{folderName}" is not in the image folder. <Link to="/images">Go back</Link></div>;
  else main = <RootView tree={tree} onChanged={load} onNewFolder={() => setNewFolder(true)} />;

  return (
    <div className="proj">
      <header className="proj-bar">
        <Link to="/project" className="proj-title">Diagram Player</Link>
        <span className="proj-root" title="The shared image folder" data-testid="images-name">{imageName || "Shared images"}</span>
        <Link to="/project" className="proj-link">← Project</Link>
        <span className="proj-spacer" />
        <ThemeToggle />
      </header>
      {(msg || error) && <div className="error" role="alert">{msg ?? error}</div>}
      <nav className="proj-tree" aria-label="Image folders">
        <ul>
          <li><Link to="/images" className={`tree-section${!folderName ? " on" : ""}`}><span className="tree-name">All images</span></Link>
            <ul>
              {tree?.folders.map((f) => (
                <li key={f.name}><Link to={`/images?folder=${encodeURIComponent(f.name)}`} className={`tree-pres${f.name === folderName ? " on" : ""}`}><span className="tree-name">{f.name}</span><span className="tree-count">{f.images.length}</span></Link></li>
              ))}
              {imagePhase === "ready" && <li><button className="tree-add" onClick={() => setNewFolder(true)}>+ New folder</button></li>}
            </ul>
          </li>
        </ul>
        {imagePhase === "ready" && <button className="tree-add tree-add-section" onClick={() => void chooseImages()}>Use another image folder…</button>}
      </nav>
      <main className="proj-main">{main}</main>
      {newFolder && images && <NewFolder onClose={() => setNewFolder(false)} onCreate={async (name, description) => { try { await images.createFolder(name, description); await load(); setNewFolder(false); navigate(`/images?folder=${encodeURIComponent(name)}`); return null; } catch (e) { return e instanceof Error ? e.message : String(e); } }} />}
    </div>
  );
}

function RootView({ tree, onChanged, onNewFolder }: { tree: ImageTree; onChanged: () => Promise<void>; onNewFolder: () => void }) {
  const images = useProject((s) => s.images);
  const [description, setDescription] = useState(tree.root.description);
  const [tags, setTags] = useState(tree.root.tags);
  const [folders, setFolders] = useState<Record<string, string>>(tree.root.folders);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = description !== tree.root.description || tags.join("|") !== tree.root.tags.join("|") || tree.folders.some((f) => (folders[f.name] ?? "") !== (tree.root.folders[f.name] ?? ""));
  const save = async () => {
    try {
      await images!.saveRoot({ description, tags, folders });
      setMsg(null);
      await onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  const total = tree.folders.reduce((n, f) => n + f.images.length, 0);
  return (
    <div className="images-root" data-testid="images-root">
      <h2>Shared images</h2>
      <p className="hint">{plural(total, "image")} in {plural(tree.folders.length, "folder")}. Saved as <code>images.yaml</code> in the image folder.</p>
      <div className="form">
        <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Image folder description" placeholder="What this collection is for" /></label>
        <TagsField tags={tags} onChange={setTags} label="Tags for all images" />
        <p className="hint">These tags apply to every image in the folder.</p>
        {tree.folders.length > 0 && <h3>Folders</h3>}
        {tree.folders.map((f) => (
          <label key={f.name}><Link to={`/images?folder=${encodeURIComponent(f.name)}`}>{f.name}</Link> <span className="hint">{plural(f.images.length, "image")}</span>
            <input value={folders[f.name] ?? ""} onChange={(e) => setFolders({ ...folders, [f.name]: e.target.value })} aria-label={`Description of folder ${f.name}`} placeholder="What is in this folder" />
          </label>
        ))}
        {msg && <div className="error" role="alert">{msg}</div>}
        <div className="row"><button className="primary" disabled={!dirty} onClick={() => void save()}>Save</button><button onClick={onNewFolder}>+ New folder</button></div>
      </div>
    </div>
  );
}

function FolderView({ tree, folder, open, onChanged, onOpen }: { tree: ImageTree; folder: ImageFolder; open: ImageItem | undefined; onChanged: () => Promise<void>; onOpen: (file?: string) => void }) {
  const images = useProject((s) => s.images)!;
  const [problems, setProblems] = useState<string[]>([]);
  const add = async (files: File[]) => {
    const bad: string[] = [];
    for (const f of files) {
      try { await images.addImage(folder.name, f.name, new Uint8Array(await f.arrayBuffer())); }
      catch (e) { bad.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`); }
    }
    setProblems(bad);
    await onChanged();
  };
  const saveImage = async (item: ImageItem) => {
    await images.saveFolder(folder.name, folder.images.map((i) => (i.file === item.file ? item : i)));
    await onChanged();
  };
  return (
    <div className="images-folder" data-testid="images-folder">
      <p className="crumb"><Link to="/images">Shared images</Link> / {folder.name}</p>
      <div className="pres-head">
        <h2>{folder.name}</h2>
        <label className="button-like">
          + Add images…
          <input type="file" hidden multiple accept="image/*,.svg" data-testid="images-file" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void add(f); }} />
        </label>
      </div>
      {folder.description && <p className="hint">{folder.description}</p>}
      {problems.length > 0 && <div className="error" role="alert">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      {folder.images.length === 0 ? (
        <div className="empty-state small"><p>No images in this folder yet. Add png, jpeg, gif, webp or svg files.</p></div>
      ) : (
        <ul className="image-grid" data-testid="image-grid">
          {folder.images.map((i) => (
            <li key={i.file}>
              <button className="image-card" onClick={() => onOpen(i.file)} data-testid="image-card" aria-label={`Image ${i.file}`}>
                <ImageThumb folder={folder.name} file={i.file} />
                <span className="image-name">{i.file}</span>
              </button>
              <TagChips tags={effectiveTags(tree.root, i.tags)} />
            </li>
          ))}
        </ul>
      )}
      {open && <ImageDetails tree={tree} folder={folder.name} item={open} onClose={() => onOpen()} onSave={saveImage} onDelete={async () => { await images.deleteImage(folder.name, open.file); await images.saveFolder(folder.name, folder.images.filter((x) => x.file !== open.file)); onOpen(); await onChanged(); }} />}
    </div>
  );
}

export function ImageThumb({ folder, file, large = false }: { folder: string; file: string; large?: boolean }) {
  const images = useProject((s) => s.images);
  const url = useBlobUrl(() => images?.readImage(folder, file) ?? null, [images, folder, file]);
  return <span className={`image-thumb${large ? " large" : ""}`}>{url ? <img src={url} alt="" /> : null}</span>;
}

function ImageDetails({ tree, folder, item, onClose, onSave, onDelete }: { tree: ImageTree; folder: string; item: ImageItem; onClose: () => void; onSave: (i: ImageItem) => Promise<void>; onDelete: () => Promise<void> }) {
  const [description, setDescription] = useState(item.description);
  const [tags, setTags] = useState(item.tags);
  const [confirm, setConfirm] = useState(false);
  const inherited = tree.root.tags.filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()));
  return (
    <Modal title={item.file} onClose={onClose}>
      <ImageThumb folder={folder} file={item.file} large />
      <label>Description<input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Image description" placeholder="What the picture shows" /></label>
      <TagsField tags={tags} onChange={setTags} label="Image tags" />
      {inherited.length > 0 && <p className="hint">Also found by the whole folder's tags: {inherited.join(", ")}.</p>}
      <p className="hint">Saved in <code>{folder}/images.yaml</code>.</p>
      <div className="buttons">
        {confirm ? <><span>Delete this image permanently?</span><button onClick={() => setConfirm(false)}>Keep</button><button className="danger" onClick={() => void onDelete()}>Delete</button></> : <>
          <button className="danger" onClick={() => setConfirm(true)}>Delete…</button>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={() => void onSave({ file: item.file, description, tags }).then(onClose)}>Save</button></>}
      </div>
    </Modal>
  );
}

function NewFolder({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, description: string) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const bad = name ? validateImageName(name, "folder") : null;
  const submit = async () => { if (!name || bad) return; const e = await onCreate(name, description); if (e) setMsg(e); };
  return (
    <Modal title="New image folder" onClose={onClose}>
      <label>Folder name<input autoFocus value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} onKeyDown={(e) => e.key === "Enter" && void submit()} aria-label="Image folder name" /></label>
      {bad && <div className="error" role="alert">{bad}</div>}
      <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} aria-label="New folder description" placeholder="What goes in this folder" /></label>
      <div className="msg" role="alert">{msg}</div>
      <div className="buttons"><button onClick={onClose}>Cancel</button><button className="primary" disabled={!name || !!bad} onClick={() => void submit()}>Create</button></div>
    </Modal>
  );
}
