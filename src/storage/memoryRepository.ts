import { sameName, sourceKind, validateName, type Presentation } from "../model/presentation";
import { checkAsset, mimeOf } from "./assets";
import { LibraryError, type LibraryEntry, type LibraryRepository, type Loaded } from "./repository";

/** In-memory repository for tests and UI development. */
export class MemoryRepository implements LibraryRepository {
  private items = new Map<string, { p: Presentation; modified: number }>();
  private assets = new Map<string, Map<string, Blob>>();
  private clock = 0;

  private find(name: string) {
    for (const [k, v] of this.items) if (sameName(k, name)) return [k, v] as const;
    return undefined;
  }

  async list(): Promise<LibraryEntry[]> {
    return [...this.items.values()]
      .map(({ p, modified }) => ({ name: p.name, source: sourceKind(p.meta), status: "ok" as const, groupCount: p.meta.groups.length, lastModified: modified }))
      .sort((a, b) => b.lastModified - a.lastModified);
  }

  async get(name: string): Promise<Loaded> {
    const f = this.find(name);
    if (!f) throw new LibraryError("not-found", `No presentation named "${name}".`);
    return { presentation: structuredClone(f[1].p), lastModified: f[1].modified };
  }

  async exists(name: string) {
    return !!this.find(name);
  }

  async create(p: Presentation) {
    const bad = validateName(p.name);
    if (bad) throw new LibraryError("name-invalid", bad);
    if (this.find(p.name)) throw new LibraryError("name-taken", `"${p.name}" already exists.`);
    const modified = ++this.clock;
    this.items.set(p.name, { p: structuredClone(p), modified });
    return modified;
  }

  async save(p: Presentation, expectedLastModified: number) {
    const f = this.find(p.name);
    if (!f) throw new LibraryError("not-found", `No presentation named "${p.name}".`);
    if (f[1].modified !== expectedLastModified) throw new LibraryError("conflict", `"${p.name}" changed since it was loaded.`);
    const modified = ++this.clock;
    this.items.set(f[0], { p: structuredClone(p), modified });
    return modified;
  }

  async delete(name: string) {
    const f = this.find(name);
    if (f) {
      this.items.delete(f[0]);
      this.assets.delete(f[0]);
    }
  }

  private folder(name: string, create = false) {
    const f = this.find(name);
    if (!f) throw new LibraryError("not-found", `No presentation named "${name}".`);
    let m = this.assets.get(f[0]);
    if (!m && create) this.assets.set(f[0], (m = new Map()));
    return m;
  }

  async listAssets(name: string) {
    return [...(this.folder(name)?.keys() ?? [])].sort();
  }

  async readAsset(name: string, file: string) {
    const b = this.folder(name)?.get(file);
    if (!b) throw new LibraryError("not-found", `"${file}" is not in the assets of "${name}".`);
    return b;
  }

  async writeAsset(name: string, file: string, data: Blob) {
    const bytes = new Uint8Array(await data.arrayBuffer());
    const bad = checkAsset(file, bytes);
    if (bad) throw new LibraryError("asset-invalid", bad);
    this.folder(name, true)!.set(file, new Blob([bytes], { type: mimeOf(file) }));
  }

  async deleteAsset(name: string, file: string) {
    this.folder(name)?.delete(file);
  }
}
