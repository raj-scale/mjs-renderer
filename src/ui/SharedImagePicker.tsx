import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { extensionOf, imageSearchEntry } from "../model/images";
import { searchEntries } from "../model/project";
import { svgToPng } from "../diagram/rasterize";
import { useProject } from "../storage/projectStore";
import type { ImageTree } from "../storage/images";
import { ImageThumb } from "./ImagesPage";
import { Modal } from "./Modal";

/**
 * Picks an image from the shared image folder for a slide (Phase 51). The slide keeps its own copy in its assets folder, so it plays the same
 * wherever the project is opened; an SVG icon is converted to a PNG on the way in.
 */
export function SharedImagePicker({ onClose, onPick }: { onClose: () => void; onPick: (files: File[]) => void }) {
  const { imagePhase, images, init, imageName } = useProject();
  const [tree, setTree] = useState<ImageTree | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void init(); }, [init]);
  useEffect(() => { void images?.load().then(setTree, (e) => setMsg(e instanceof Error ? e.message : String(e))); }, [images]);

  const choose = async (folder: string, file: string) => {
    try {
      const blob = await images!.readImage(folder, file);
      const ext = extensionOf(file);
      const name = file.replace(/\.[^.]+$/, "");
      const out = ext === "svg" ? new File([await svgToPng(blob)], `${name}.png`, { type: "image/png" }) : new File([blob], file.replace(/\.jpeg$/i, ".jpg"), { type: blob.type });
      onPick([out]);
      onClose();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const all = tree ? tree.folders.flatMap((f) => f.images.map((i) => ({ folder: f.name, item: i, entry: imageSearchEntry(tree.root, f.name, i.file, i) }))) : [];
  const shown = q.trim() ? searchEntries(all.map((a) => a.entry), q).map((e) => all.find((a) => a.entry === e)!) : all;
  return (
    <Modal title="Shared images" onClose={onClose}>
      {imagePhase !== "ready" ? (
        <p>No shared image folder is connected for this project. <Link to="/images">Connect one on the Images screen</Link>.{imagePhase === "needs-permission" && ` Reconnect to ${imageName} there first.`}</p>
      ) : !tree ? <p>Loading…</p> : (
        <>
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search shared images" placeholder="Search by name, tag or description" />
          {shown.length === 0 ? <p className="hint">No images match.</p> : (
            <ul className="image-grid picker" data-testid="shared-grid">
              {shown.map((a) => (
                <li key={`${a.folder}/${a.item.file}`}>
                  <button className="image-card" onClick={() => void choose(a.folder, a.item.file)} title={a.item.description || a.item.file} aria-label={`Use ${a.folder}/${a.item.file}`}>
                    <ImageThumb folder={a.folder} file={a.item.file} />
                    <span className="image-name">{a.item.file}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {msg && <div className="error" role="alert">{msg}</div>}
      <div className="buttons"><button onClick={onClose}>Close</button></div>
    </Modal>
  );
}
