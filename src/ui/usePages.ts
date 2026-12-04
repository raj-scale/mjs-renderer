import { useEffect, useState } from "react";
import type { PageSnapshot } from "../sync/channel";
import { sameName } from "../model/presentation";
import { useLibrary } from "../storage/library";
import type { Meta } from "../model/presentation";

export type LoadedPage = PageSnapshot;

/** The names of the pages a presentation's page groups use, each once, in order of first use. */
export function pageNames(meta: Pick<Meta, "groups"> | null | undefined): string[] {
  const out: string[] = [];
  for (const g of meta?.groups ?? []) if (g.page && !out.some((n) => sameName(n, g.page!.name))) out.push(g.page.name);
  return out;
}

/** Pages a flow shows (Phase 41.2). `undefined` for a page that is not in the library or cannot be read. */
export interface PagesState {
  pages: ReadonlyMap<string, LoadedPage | undefined>;
  /** True until every page has been read (or has failed). */
  loading: boolean;
}

/**
 * Reads the pages used by `meta`'s page groups from the library. `withAssets` also reads their images (the control screen sends them
 * on to the presentation window; the edit screen only needs the metadata). Reloaded when the set of pages changes or `reload` does.
 */
export function usePages(meta: Pick<Meta, "groups"> | null | undefined, withAssets: boolean, reload = 0): PagesState {
  const names = pageNames(meta);
  const key = names.join("\n");
  const [state, setState] = useState<PagesState>({ pages: new Map(), loading: names.length > 0 });
  useEffect(() => {
    const repo = useLibrary.getState().repo;
    if (names.length === 0 || !repo) return setState((s) => (s.pages.size || s.loading ? { pages: new Map(), loading: false } : s));
    let stale = false;
    setState((s) => ({ pages: s.pages, loading: true }));
    void Promise.all(
      names.map(async (name): Promise<[string, LoadedPage | undefined]> => {
        try {
          const { presentation } = await repo.get(name);
          const wanted = withAssets ? [...new Set((presentation.meta.props ?? []).flatMap((p) => (p.kind === "image" ? [p.asset] : [])))] : [];
          const got = await Promise.all(wanted.map((f) => repo.readAsset(name, f).then((b) => [f, b] as const, () => null)));
          const assets = Object.fromEntries(got.filter((x): x is readonly [string, Blob] => !!x));
          return [name, { presentation, assets }];
        } catch {
          return [name, undefined];
        }
      }),
    ).then((r) => {
      if (!stale) setState({ pages: new Map(r), loading: false });
    });
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, withAssets, reload]);
  return state;
}

/** How many groups each loaded page has, for `stageAt`. */
export const pageCounts = (pages: PagesState["pages"]): Map<string, number> =>
  new Map([...pages].filter(([, p]) => p).map(([n, p]) => [n, p!.presentation.meta.groups.length]));
