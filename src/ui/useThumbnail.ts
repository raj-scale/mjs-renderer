import { useEffect, useState } from "react";
import { sourceKind } from "../model/presentation";
import { renderThumbnail, THUMB_WIDTH } from "../diagram/thumbnail";
import { useProject } from "../storage/projectStore";
import type { LibraryEntry } from "../storage/repository";

/**
 * The slide's thumbnail as an object URL: `<slide>.png` in the presentation folder. When there is none, or the slide changed after it was
 * made, the whole diagram is drawn and the file is written, so it stays current without a step of its own. Null until it is there, and
 * for a slide that cannot be drawn.
 */
const jobs = new Map<string, Promise<Blob>>();

/** A thumbnail saved when they were smaller (480 px) is drawn again, so that it is readable when enlarged. */
async function wideEnough(blob: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(blob);
    const ok = bmp.width >= THUMB_WIDTH;
    bmp.close();
    return ok;
  } catch {
    return true; // cannot tell (no bitmap support): keep it
  }
}

export function useThumbnail(section: string, presentation: string, entry: LibraryEntry): string | null {
  const repo = useProject((s) => s.repo);
  const [url, setUrl] = useState<string | null>(null);
  const usable = entry.status === "ok" || entry.status === "no-metadata";
  useEffect(() => {
    if (!repo || !usable) return setUrl(null);
    let dead = false;
    let made: string | null = null;
    const show = (blob: Blob) => {
      if (dead) return;
      if (made) URL.revokeObjectURL(made);
      made = URL.createObjectURL(blob);
      setUrl(made);
    };
    const key = `${section}/${presentation}/${entry.name}/${entry.lastModified}`;
    let job = jobs.get(key);
    if (!job) {
      // one reader or writer per slide at a time: a second effect (StrictMode, a re-render) would otherwise read a half-written file
      job = (async () => {
        const have = await repo.readThumbnail(section, presentation, entry.name);
        if (have && have.blob.size > 0 && have.lastModified >= entry.lastModified && (await wideEnough(have.blob))) return have.blob;
        const loaded = await (await repo.slideRepo(section, presentation)).get(entry.name);
        const slides = await repo.slideRepo(section, presentation);
        const props = loaded.presentation.meta.props ?? [];
        const images: Record<string, Blob> = {};
        for (const p of props) if (p.kind === "image" && !images[p.asset]) { try { images[p.asset] = await slides.readAsset(entry.name, p.asset); } catch { /* left out */ } }
        const blob = await renderThumbnail(loaded.presentation.source, sourceKind(loaded.presentation.meta), "written", { props, images });
        await repo.writeThumbnail(section, presentation, entry.name, new Uint8Array(await blob.arrayBuffer()));
        return blob;
      })();
      jobs.set(key, job);
      void job.catch(() => jobs.delete(key));
    }
    job.then(show, () => { /* a slide that does not draw has no picture */ });
    return () => {
      dead = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [repo, section, presentation, entry.name, entry.lastModified, usable]);
  return url;
}
