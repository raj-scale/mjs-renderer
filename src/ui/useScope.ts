import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useProject } from "../storage/projectStore";
import type { LibraryEntry } from "../storage/repository";

/**
 * Where the slide screens are (Phase 49). Inside a project they live under `/p/<section>/<presentation>/`, and "back" means that
 * presentation's page; the old flat library keeps its short addresses and its Library page. Every link and navigation on the setup
 * and control screens goes through this, so one screen serves both.
 */
export interface Scope {
  scoped: boolean;
  /** The folders of the presentation the screens are in (empty for the flat library). */
  section: string;
  presentation: string;
  /** Where "back" goes. */
  home: string;
  homeLabel: string;
  setup(name: string): string;
  control(name: string): string;
}

const enc = encodeURIComponent;

export function useScope(): Scope {
  const { section, presentation } = useParams();
  if (!section || !presentation) {
    return { scoped: false, section: "", presentation: "", home: "/library", homeLabel: "← Library", setup: (n) => `/setup/${enc(n)}`, control: (n) => `/control/${enc(n)}` };
  }
  const base = `/p/${enc(section)}/${enc(presentation)}`;
  return { scoped: true, section, presentation, home: `/project/${enc(section)}/${enc(presentation)}`, homeLabel: "← Slides", setup: (n) => `${base}/setup/${enc(n)}`, control: (n) => `${base}/control/${enc(n)}` };
}

/** The slide before and after `name` in its presentation's order, for the presenter's slide buttons (Phase 49.5). Absent outside a project. */
export function useSlideOrder(scope: Scope, name: string): { index: number; total: number; prev?: string; next?: string; names: string[]; entries: LibraryEntry[] } | null {
  const [names, setNames] = useState<string[] | null>(null);
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    if (!scope.scoped) return;
    let dead = false;
    void useProject.getState().ready().then((repo) => repo?.slides(scope.section, scope.presentation)).then((l) => { if (!dead && l) { setNames(l.names); setEntries(l.entries); } }, () => undefined);
    return () => { dead = true; };
  }, [scope.scoped, scope.section, scope.presentation]);
  if (!scope.scoped || !names) return null;
  const i = names.findIndex((n) => n.toLowerCase() === name.toLowerCase());
  if (i < 0) return null;
  return { index: i, total: names.length, prev: names[i - 1], next: names[i + 1], names, entries };
}
