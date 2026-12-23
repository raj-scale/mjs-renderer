import { useEffect, useState } from "react";
import { templateAssets, type Template } from "../model/template";
import type { ProjectRepository } from "../storage/project";

const NONE: Readonly<Record<string, string>> = {};

/** Object URLs for the images a template's folder holds that the template uses; revoked when they change or the component goes. */
export function useTemplateAssets(repo: ProjectRepository | null, folder: string, template: Template | null): Readonly<Record<string, string>> {
  const [urls, setUrls] = useState<Readonly<Record<string, string>>>(NONE);
  const key = template ? templateAssets(template).sort().join("|") : "";
  useEffect(() => {
    if (!repo || !key) return setUrls(NONE);
    let dead = false;
    const made: string[] = [];
    void (async () => {
      const out: Record<string, string> = {};
      for (const name of key.split("|")) {
        try { const u = URL.createObjectURL(await repo.readTemplateAsset(folder, name)); made.push(u); out[name] = u; } catch { /* a missing image shows as empty */ }
      }
      if (dead) made.forEach(URL.revokeObjectURL); else setUrls(out);
    })();
    return () => { dead = true; made.forEach(URL.revokeObjectURL); };
  }, [repo, folder, key]);
  return urls;
}
