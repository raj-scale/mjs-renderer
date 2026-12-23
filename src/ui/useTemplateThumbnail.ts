import { useEffect, useState } from "react";
import { renderTemplateThumbnail } from "../diagram/templateThumbnail";
import { templateAssets } from "../model/template";
import { useProject } from "../storage/projectStore";
import type { ProjectRepository } from "../storage/project";

const jobs = new Map<string, Promise<Blob>>();

/**
 * The template's picture, `thumbnail.png` in its folder. When there is none, or `template.yaml` is newer, it is drawn and written, so it stays
 * current without a step of its own. One job per template at a time.
 */
export function ensureTemplateThumbnail(repo: ProjectRepository, folder: string): Promise<Blob> {
  const run = async () => {
    const modified = await repo.templateModified(folder);
    const have = await repo.readTemplateThumbnail(folder);
    if (have && have.blob.size > 0 && have.lastModified >= modified) return have.blob;
    const t = await repo.readTemplate(folder);
    const images: Record<string, Blob> = {};
    for (const a of templateAssets(t)) { try { images[a] = await repo.readTemplateAsset(folder, a); } catch { /* a missing image is left out */ } }
    const blob = await renderTemplateThumbnail(t, images);
    await repo.writeTemplateThumbnail(folder, new Uint8Array(await blob.arrayBuffer()));
    return blob;
  };
  const key = folder;
  let job = jobs.get(key);
  if (!job) {
    job = run().finally(() => jobs.delete(key));
    jobs.set(key, job);
  }
  return job;
}

/** The template's picture as an object URL, or null until it is there (or when the template cannot be drawn). `version` redraws it after an edit. */
export function useTemplateThumbnail(folder: string, enabled = true, version = 0): string | null {
  const repo = useProject((s) => s.repo);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!repo || !enabled) return setUrl(null);
    let dead = false;
    let made: string | null = null;
    ensureTemplateThumbnail(repo, folder).then((b) => { if (!dead) { made = URL.createObjectURL(b); setUrl(made); } }, () => { /* no picture */ });
    return () => { dead = true; if (made) URL.revokeObjectURL(made); };
  }, [repo, folder, enabled, version]);
  return url;
}
