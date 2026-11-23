/** Small app settings kept in this browser (localStorage). Every access is guarded: storage can be blocked or empty. */
export interface Settings {
  /** Create draft groups when an SVG is imported (Phase 21). Off by default. */
  draftOnImport: boolean;
}

const KEY = "dp.settings";
const DEFAULTS: Settings = { draftOnImport: false };

export function getSettings(): Settings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return { draftOnImport: v.draftOnImport === true };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), [key]: value }));
  } catch {
    /* not saved; the setting applies for this session only through the caller's state */
  }
}

/** Marks a just-imported presentation so its setup screen drafts the groups once, when the diagram is laid out. */
export const draftFlag = (name: string) => `dp.draft:${name}`;
