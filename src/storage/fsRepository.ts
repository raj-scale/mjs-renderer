import { MetaSchema, migrateMeta, sameName, validateName, emptyMeta, emptySvgMeta, sourceKind, type Meta, type Presentation, type SourceKind } from "../model/presentation";
import { assetsFolder, checkAsset, mimeOf } from "./assets";
import { LibraryError, type LibraryEntry, type LibraryRepository, type Loaded } from "./repository";

/** The subset of FileSystemDirectoryHandle the repository needs (also implemented by test fakes). */
export interface DirLike {
  values(): AsyncIterable<{ kind: "file" | "directory"; name: string }>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileLike>;
  removeEntry(name: string, opts?: { recursive?: boolean }): Promise<void>;
  /** The assets folder of a presentation lives in a sub-folder. */
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirLike>;
}
export interface FileLike {
  getFile(): Promise<{ text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer>; lastModified: number }>;
  createWritable(): Promise<{ write(data: string | Uint8Array): Promise<void>; close(): Promise<void> }>;
}

const MMD = ".mmd";
const SVG = ".svg";
const JSON_EXT = ".json";
const EXT: Record<SourceKind, string> = { mermaid: MMD, svg: SVG };

interface Found {
  name: string;
  mmd?: string; // actual file names, preserving case
  svg?: string;
  json?: string;
}

/** The diagram file of an entry, and its kind. Both kinds at once is ambiguous, so there is none. */
const diagramFile = (f: Found): { file: string; kind: SourceKind } | undefined =>
  f.mmd && f.svg ? undefined : f.mmd ? { file: f.mmd, kind: "mermaid" } : f.svg ? { file: f.svg, kind: "svg" } : undefined;
const ambiguous = (f: Found) => !!(f.mmd && f.svg);
const ambiguousMessage = (f: Found) => `Both ${f.mmd} and ${f.svg} exist. Keep one of them.`;

export class FsRepository implements LibraryRepository {
  /** `reserved` are file names that belong to the folder, not to a slide (a project's `presentation.json`). */
  constructor(private dir: DirLike, private opts: { reserved?: readonly string[] } = {}) {}

  private isReserved(file: string) {
    return !!this.opts.reserved?.some((r) => r.toLowerCase() === file.toLowerCase());
  }

  /** Groups directory files into presentations by base name, case-insensitively. */
  private async scan(): Promise<Map<string, Found>> {
    const found = new Map<string, Found>();
    for await (const e of this.dir.values()) {
      if (e.kind !== "file" || this.isReserved(e.name)) continue;
      const ext = [MMD, SVG, JSON_EXT].find((x) => e.name.endsWith(x)) ?? null;
      if (!ext) continue;
      const base = e.name.slice(0, -ext.length);
      if (validateName(base)) continue; // not a name this app can manage
      const key = base.toLowerCase();
      const f = found.get(key) ?? { name: base };
      if (ext === MMD) {
        f.mmd = e.name;
        f.name = base;
      } else if (ext === SVG) {
        f.svg = e.name;
        f.name = base;
      } else f.json = e.name;
      found.set(key, f);
    }
    return found;
  }

  private async read(file: string) {
    const f = await (await this.dir.getFileHandle(file)).getFile();
    return { text: await f.text(), lastModified: f.lastModified };
  }

  private parseMeta(text: string): Meta {
    return MetaSchema.parse(migrateMeta(JSON.parse(text)));
  }

  async list(): Promise<LibraryEntry[]> {
    const out: LibraryEntry[] = [];
    for (const f of (await this.scan()).values()) {
      const diagram = diagramFile(f);
      const src = diagram ? await this.read(diagram.file) : undefined;
      const json = f.json ? await this.read(f.json) : undefined;
      const lastModified = Math.max(src?.lastModified ?? 0, json?.lastModified ?? 0);

      let meta: Meta | undefined;
      let jsonError: string | undefined;
      if (json) {
        try {
          meta = this.parseMeta(json.text);
        } catch (err) {
          jsonError = describeMetaError(err);
        }
      }
      if (ambiguous(f)) {
        out.push({ name: f.name, source: "mermaid", status: "unreadable", message: ambiguousMessage(f), groupCount: 0, lastModified });
        continue;
      }
      if (!diagram) {
        // A lone .json is only ours if it parses as metadata; otherwise it is an unrelated file.
        if (meta) out.push({ name: f.name, source: sourceKind(meta), status: "missing-source", message: `${f.name}${EXT[sourceKind(meta)]} is missing.`, groupCount: meta.groups.length, lastModified });
        continue;
      }
      const mismatch = meta && sourceKind(meta) !== diagram.kind ? formatMismatch(f.json!, diagram) : undefined;
      if (!json) out.push({ name: f.name, source: diagram.kind, status: "no-metadata", message: "No groups yet.", groupCount: 0, lastModified });
      else if (jsonError) out.push({ name: f.name, source: diagram.kind, status: "unreadable", message: jsonError, groupCount: 0, lastModified });
      else if (mismatch) out.push({ name: f.name, source: diagram.kind, status: "unreadable", message: mismatch, groupCount: 0, lastModified });
      else out.push({ name: f.name, source: diagram.kind, status: "ok", groupCount: meta!.groups.length, ...(meta!.tags?.length ? { tags: meta!.tags } : {}), ...(meta!.walkthrough ? { walkthrough: true as const } : {}), lastModified });
    }
    return out.sort((a, b) => b.lastModified - a.lastModified || a.name.localeCompare(b.name));
  }

  async get(name: string): Promise<Loaded> {
    const f = (await this.scan()).get(name.toLowerCase());
    if (!f) throw new LibraryError("not-found", `No presentation named "${name}".`);
    if (ambiguous(f)) throw new LibraryError("unreadable", ambiguousMessage(f));
    const diagram = diagramFile(f);
    if (!diagram) {
      let kind: SourceKind = "mermaid";
      try {
        if (f.json) kind = sourceKind(this.parseMeta((await this.read(f.json)).text));
      } catch {
        // an unreadable .json: the message below still names the likeliest file
      }
      throw new LibraryError("missing-source", `${f.name}${EXT[kind]} is missing, so "${f.name}" cannot be opened.`);
    }
    const src = await this.read(diagram.file);
    let meta = diagram.kind === "svg" ? emptySvgMeta() : emptyMeta();
    let lastModified = src.lastModified;
    if (f.json) {
      const json = await this.read(f.json);
      try {
        meta = this.parseMeta(json.text);
      } catch (err) {
        throw new LibraryError("unreadable", `${f.json}: ${describeMetaError(err)}`);
      }
      if (sourceKind(meta) !== diagram.kind) throw new LibraryError("unreadable", formatMismatch(f.json, diagram));
      lastModified = Math.max(lastModified, json.lastModified);
    }
    return { presentation: { name: f.name, source: src.text, meta }, lastModified };
  }

  async exists(name: string) {
    return (await this.scan()).has(name.toLowerCase());
  }

  async create(p: Presentation) {
    const bad = validateName(p.name);
    if (bad) throw new LibraryError("name-invalid", bad);
    if (this.isReserved(`${p.name}.json`)) throw new LibraryError("name-invalid", `"${p.name}" is used by the folder itself. Choose another name.`);
    const existing = (await this.scan()).get(p.name.toLowerCase());
    if (existing && sameName(existing.name, p.name)) throw new LibraryError("name-taken", `"${existing.name}" already exists.`);
    return this.write(p);
  }

  async save(p: Presentation, expectedLastModified: number) {
    const bad = validateName(p.name);
    if (bad) throw new LibraryError("name-invalid", bad);
    const f = (await this.scan()).get(p.name.toLowerCase());
    if (!f) throw new LibraryError("not-found", `No presentation named "${p.name}".`);
    if (ambiguous(f)) throw new LibraryError("unreadable", ambiguousMessage(f));
    const existing = diagramFile(f);
    if (existing && existing.kind !== sourceKind(p.meta)) throw new LibraryError("conflict", `"${f.name}" is a ${existing.kind === "svg" ? "SVG" : "Mermaid"} presentation on disk and cannot be saved as the other kind.`);
    let current = 0;
    for (const file of [existing?.file, f.json]) if (file) current = Math.max(current, (await this.read(file)).lastModified);
    if (current !== expectedLastModified) throw new LibraryError("conflict", `"${f.name}" changed on disk since it was loaded.`);
    return this.write({ ...p, name: f.name });
  }

  async delete(name: string) {
    const f = (await this.scan()).get(name.toLowerCase());
    if (!f) return;
    for (const file of [f.mmd, f.svg, f.json]) {
      if (!file) continue;
      try {
        await this.dir.removeEntry(file);
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
    }
    try {
      await this.dir.removeEntry(assetsFolder(f.name), { recursive: true }); // its images go with it
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
  }

  private async assetDir(name: string, create = false): Promise<DirLike | null> {
    const f = (await this.scan()).get(name.toLowerCase());
    if (!f) throw new LibraryError("not-found", `No presentation named "${name}".`);
    try {
      return await this.dir.getDirectoryHandle(assetsFolder(f.name), { create });
    } catch (err) {
      if (!create && isNotFound(err)) return null;
      throw err;
    }
  }

  async listAssets(name: string) {
    const d = await this.assetDir(name);
    const out: string[] = [];
    if (d) for await (const e of d.values()) if (e.kind === "file") out.push(e.name);
    return out.sort();
  }

  async readAsset(name: string, file: string) {
    const d = await this.assetDir(name);
    try {
      if (!d) throw new DOMException("not found", "NotFoundError");
      const f = await (await d.getFileHandle(file)).getFile();
      return new Blob([await f.arrayBuffer()], { type: mimeOf(file) });
    } catch (err) {
      if (isNotFound(err)) throw new LibraryError("not-found", `"${file}" is not in the assets of "${name}".`);
      throw err;
    }
  }

  async writeAsset(name: string, file: string, data: Blob) {
    const bytes = new Uint8Array(await data.arrayBuffer());
    const bad = checkAsset(file, bytes);
    if (bad) throw new LibraryError("asset-invalid", bad);
    const d = (await this.assetDir(name, true))!;
    const w = await (await d.getFileHandle(file, { create: true })).createWritable();
    await w.write(bytes);
    await w.close();
  }

  async deleteAsset(name: string, file: string) {
    const d = await this.assetDir(name);
    try {
      await d?.removeEntry(file);
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
  }

  /**
   * Writes the diagram file (`.mmd` or `.svg`, by `Meta.source`) first, then `.json`. createWritable() stages data in a swap file and
   * replaces the target on close(), so each file is replaced atomically. A failure between
   * the two leaves a consistent previous pair or a lone .mmd, never a corrupt file.
   */
  private async write(p: Presentation): Promise<number> {
    const file = p.name + EXT[sourceKind(p.meta)];
    await this.writeFile(file, p.source);
    await this.writeFile(p.name + JSON_EXT, JSON.stringify(p.meta, null, 2) + "\n");
    const a = (await this.read(file)).lastModified;
    const b = (await this.read(p.name + JSON_EXT)).lastModified;
    return Math.max(a, b);
  }

  private async writeFile(file: string, data: string) {
    const w = await (await this.dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(data);
    await w.close();
  }
}

const isNotFound = (err: unknown) => (err instanceof DOMException && err.name === "NotFoundError") || !!(err as Error)?.message?.includes("NotFound");

function formatMismatch(jsonFile: string, diagram: { file: string; kind: SourceKind }): string {
  return diagram.kind === "svg"
    ? `${jsonFile} describes a Mermaid presentation but ${diagram.file} is an SVG. Add "source": "svg" to the JSON.`
    : `${jsonFile} describes an SVG presentation but ${diagram.file} is Mermaid text.`;
}

function describeMetaError(err: unknown): string {
  if (err instanceof SyntaxError) return "Not valid JSON.";
  const issue = (err as { issues?: { path: PropertyKey[]; message: string }[] }).issues?.[0];
  if (issue?.path.join(".") === "formatVersion") return "Unknown format version. This file was probably written by a newer version of the app.";
  return issue ? `Invalid metadata at "${issue.path.join(".")}": ${issue.message}` : "Invalid metadata.";
}
