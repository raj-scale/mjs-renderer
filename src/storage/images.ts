import { IMAGES_FILE, imageMime, imageSearchEntry, isImageFile, parseImageFolder, parseImageRoot, serializeImageFolder, serializeImageRoot, validateImageName, type ImageMeta, type ImageRootMeta } from "../model/images";
import type { SearchEntry } from "../model/project";
import { normalizeTags } from "../model/project";
import type { DirLike } from "./fsRepository";
import { LibraryError } from "./repository";

/** The shared image folder (Phase 51): sub-folders of images, each described by its own `images.yaml`, and the root's `images.yaml` for the whole. */

export interface ImageItem {
  file: string;
  description: string;
  /** Its own tags. */
  tags: string[];
}
export interface ImageFolder {
  name: string;
  description: string;
  images: ImageItem[];
}
export interface ImageTree {
  root: ImageRootMeta;
  folders: ImageFolder[];
}

async function readText(dir: DirLike, name: string): Promise<string | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return null;
    throw e;
  }
}

async function writeText(dir: DirLike, name: string, text: string): Promise<void> {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

const isNotFound = (e: unknown) => e instanceof DOMException && e.name === "NotFoundError";

export class ImageLibrary {
  constructor(private root: DirLike) {}

  private async folderDir(name: string, create = false): Promise<DirLike> {
    try {
      return await this.root.getDirectoryHandle(name, { create });
    } catch (e) {
      if (isNotFound(e)) throw new LibraryError("not-found", `No image folder "${name}".`);
      throw e;
    }
  }

  async load(): Promise<ImageTree> {
    const root = parseImageRoot(await readText(this.root, IMAGES_FILE));
    const names: string[] = [];
    for await (const e of this.root.values()) if (e.kind === "directory" && !e.name.startsWith(".")) names.push(e.name);
    names.sort((a, b) => a.localeCompare(b));
    const folders: ImageFolder[] = [];
    for (const name of names) {
      const dir = await this.folderDir(name);
      const meta = parseImageFolder(await readText(dir, IMAGES_FILE));
      const files: string[] = [];
      for await (const e of dir.values()) if (e.kind === "file" && isImageFile(e.name)) files.push(e.name);
      files.sort((a, b) => a.localeCompare(b));
      folders.push({ name, description: root.folders[name] ?? "", images: files.map((file) => ({ file, description: meta[file]?.description ?? "", tags: meta[file]?.tags ?? [] })) });
    }
    return { root, folders };
  }

  /** The root's description and tags, and the descriptions of the sub-folders. */
  async saveRoot(meta: ImageRootMeta): Promise<void> {
    await writeText(this.root, IMAGES_FILE, serializeImageRoot({ ...meta, tags: normalizeTags(meta.tags) }));
  }

  /** The descriptions and tags of the images in one sub-folder; entries for files that are gone are dropped. */
  async saveFolder(name: string, images: readonly ImageItem[]): Promise<void> {
    const dir = await this.folderDir(name);
    const out: Record<string, ImageMeta> = {};
    for (const i of images) out[i.file] = { description: i.description, tags: i.tags };
    await writeText(dir, IMAGES_FILE, serializeImageFolder(out));
  }

  async createFolder(name: string, description = ""): Promise<void> {
    const bad = validateImageName(name, "folder");
    if (bad) throw new LibraryError("name-invalid", bad);
    const tree = await this.load();
    if (tree.folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) throw new LibraryError("name-taken", `"${name}" already exists.`);
    await this.root.getDirectoryHandle(name, { create: true });
    if (description.trim()) await this.saveRoot({ ...tree.root, folders: { ...tree.root.folders, [name]: description.trim() } });
  }

  /** Puts an image in a sub-folder. Never replaces one that is there. */
  async addImage(folder: string, file: string, bytes: Uint8Array): Promise<void> {
    const bad = validateImageName(file, "file");
    if (bad) throw new LibraryError("name-invalid", bad);
    const dir = await this.folderDir(folder);
    for await (const e of dir.values()) if (e.name.toLowerCase() === file.toLowerCase()) throw new LibraryError("name-taken", `"${file}" is already in ${folder}.`);
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(bytes);
    await w.close();
  }

  async readImage(folder: string, file: string): Promise<Blob> {
    const f = await (await (await this.folderDir(folder)).getFileHandle(file)).getFile();
    return new Blob([await f.arrayBuffer()], { type: imageMime(file) });
  }

  async deleteImage(folder: string, file: string): Promise<void> {
    try {
      await (await this.folderDir(folder)).removeEntry(file);
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
  }

  async searchEntries(): Promise<SearchEntry[]> {
    const { root, folders } = await this.load();
    return folders.flatMap((f) => f.images.map((i) => imageSearchEntry(root, f.name, i.file, i)));
  }
}
