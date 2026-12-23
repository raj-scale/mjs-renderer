import { asList, asMap, asString, parseYaml, type YamlNode } from "./miniYaml";
import { normalizeTags, serializeTags, type SearchEntry } from "./project";

/**
 * The shared image folder (Phase 51), as pure functions: no file access here.
 *
 *   <image folder>/
 *     images.yaml              description and tags for every image, and a description of each sub-folder
 *     logos/
 *       images.yaml            description and tags of the images in this folder only
 *       acme.png  ...
 */

export const IMAGES_FILE = "images.yaml";
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg"] as const;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml" };

export const extensionOf = (file: string) => (file.includes(".") ? file.slice(file.lastIndexOf(".") + 1).toLowerCase() : "");
export const isImageFile = (file: string) => !file.startsWith(".") && (IMAGE_EXTENSIONS as readonly string[]).includes(extensionOf(file));
export const imageMime = (file: string) => MIME[extensionOf(file)] ?? "application/octet-stream";

/** Null when `name` can be an image's file name or a sub-folder's name, otherwise what to tell the user. */
export function validateImageName(name: string, kind: "file" | "folder"): string | null {
  if (!name.trim()) return "Enter a name.";
  if (name !== name.trim() || /[\\/:*?"<>|]/.test(name) || name.startsWith(".")) return `Use letters, digits, spaces, "-", "_" and "." in the name, and do not start it with a dot.`;
  if (name.length > 100) return "Keep the name to 100 characters.";
  if (kind === "file" && !isImageFile(name)) return `Images are ${IMAGE_EXTENSIONS.join(", ")} files.`;
  return null;
}

const str = asString;
const tagsOf = (n: YamlNode | undefined) => normalizeTags(asList(n));
const map = asMap;
const one = (v: string) => JSON.stringify(v.replace(/\s*\r?\n\s*/g, " ").trim());

// ---- the root's images.yaml ----

export interface ImageRootMeta {
  /** About the whole image folder. */
  description: string;
  /** Applies to every image in it. */
  tags: string[];
  /** A description of each sub-folder, by folder name. */
  folders: Record<string, string>;
}

export function parseImageRoot(text: string | null): ImageRootMeta {
  const y = text ? parseYaml(text) : Object.create(null);
  const folders: Record<string, string> = {};
  for (const [k, v] of Object.entries(map(y.folders))) folders[k] = typeof v === "string" ? v : str(map(v).description);
  return { description: str(y.description), tags: tagsOf(y.tags), folders };
}

export function serializeImageRoot(m: ImageRootMeta): string {
  const tags = normalizeTags(m.tags);
  const names = Object.keys(m.folders).filter((k) => m.folders[k]!.trim());
  let out = `# About the shared images. The app reads and writes it.\ndescription: ${one(m.description)}\n`;
  if (tags.length) out += `tags: ${serializeTags(tags)}\n`;
  if (names.length) out += `folders:\n${names.map((k) => `  ${JSON.stringify(k)}: ${one(m.folders[k]!)}`).join("\n")}\n`;
  return out;
}

// ---- a sub-folder's images.yaml ----

export interface ImageMeta {
  description: string;
  tags: string[];
}
export type ImageFolderMeta = Record<string, ImageMeta>;

export function parseImageFolder(text: string | null): ImageFolderMeta {
  const out: ImageFolderMeta = {};
  for (const [file, v] of Object.entries(map(text ? parseYaml(text).images : undefined))) out[file] = { description: str(map(v).description), tags: tagsOf(map(v).tags) };
  return out;
}

export function serializeImageFolder(m: ImageFolderMeta): string {
  const files = Object.keys(m).sort((a, b) => a.localeCompare(b));
  let out = "# About the images in this folder. The app reads and writes it.\n";
  if (files.length === 0) return `${out}images: {}\n`;
  out += "images:\n";
  for (const f of files) {
    const tags = normalizeTags(m[f]!.tags);
    out += `  ${JSON.stringify(f)}:\n    description: ${one(m[f]!.description)}\n${tags.length ? `    tags: ${serializeTags(tags)}\n` : ""}`;
  }
  return out;
}

/** An image's tags as the search sees them: its own and the whole folder's. */
export const effectiveTags = (root: ImageRootMeta, own: readonly string[]) => normalizeTags([...own, ...root.tags]);

/** The search entry for one image. */
export function imageSearchEntry(root: ImageRootMeta, folder: string, file: string, meta: ImageMeta): SearchEntry {
  return {
    level: "image",
    title: file,
    description: meta.description,
    tags: effectiveTags(root, meta.tags),
    text: `${folder} ${root.folders[folder] ?? ""} ${root.description}`,
    to: `/images?folder=${encodeURIComponent(folder)}&image=${encodeURIComponent(file)}`,
    where: `Images / ${folder}`,
  };
}
