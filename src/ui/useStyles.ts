import { useCallback, useEffect, useState } from "react";
import { useProject } from "../storage/projectStore";
import { bundledThemeNames } from "../model/style/themes";
import { loadStyleByName, type StyleFile } from "../model/style/library";
import type { LoadedTheme } from "../model/style/theme";

/** The project's styles (Phase 50.6), read when the screen opens and again on `reload`. Bundled styles are always there. */
export function useStyles() {
  const repo = useProject((s) => s.repo);
  const [files, setFiles] = useState<StyleFile[]>([]);
  const [ready, setReady] = useState(false);
  const reload = useCallback(async () => {
    setFiles(repo ? await repo.readStyles() : []);
    setReady(true);
  }, [repo]);
  useEffect(() => { void reload(); }, [reload]);
  return {
    files,
    ready,
    reload,
    bundled: bundledThemeNames(),
    project: files.map((f) => f.name),
    load: (name: string): LoadedTheme | null => loadStyleByName(name, files),
  };
}

/**
 * The style named in a presentation's `presentation.yaml`. `ready` is false until it has been read, so a screen can wait and draw
 * the slide once, in its style, instead of plain and then styled. Outside a project it is ready at once, with no style.
 */
export function usePresentationStyle(section: string, presentation: string): { style: string | undefined; ready: boolean } {
  const [state, setState] = useState<{ key: string; style: string | undefined } | null>(null);
  const key = `${section}/${presentation}`;
  useEffect(() => {
    if (!section || !presentation) return;
    let dead = false;
    void useProject.getState().ready().then((repo) => repo?.readPresentation(section, presentation)).then(
      (m) => { if (!dead) setState({ key, style: m?.style }); },
      () => { if (!dead) setState({ key, style: undefined }); },
    );
    return () => { dead = true; };
  }, [section, presentation, key]);
  if (!section || !presentation) return { style: undefined, ready: true };
  return state?.key === key ? { style: state.style, ready: true } : { style: undefined, ready: false };
}
