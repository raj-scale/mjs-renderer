import type { ImageProp } from "../model/effects";
import { newPropId } from "../model/presentation";
import { checkAsset } from "../storage/assets";
import type { LibraryRepository } from "../storage/repository";

const MAX_FILES = 10;

/** A name the assets folder accepts, made from the file's own name. */
export function assetNameFor(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const ext = (dot >= 0 ? fileName.slice(dot + 1) : "").toLowerCase();
  const base = (dot >= 0 ? fileName.slice(0, dot) : fileName).replace(/[^A-Za-z0-9 _.-]+/g, "-").replace(/^[\s.-]+|[\s.]+$/g, "").slice(0, 80) || "image";
  return `${base}.${ext}`;
}

/** Appends -2, -3 ... until the name is not taken. */
export function uniqueName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  for (let i = 2; ; i++) {
    const next = `${name.slice(0, dot)}-${i}${name.slice(dot)}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

async function naturalSize(blob: Blob): Promise<{ w: number; h: number }> {
  try {
    const bmp = await createImageBitmap(blob);
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    return size;
  } catch {
    return { w: 100, h: 100 };
  }
}

export interface AddResult {
  props: ImageProp[];
  errors: string[];
}

/**
 * Stores image files in the presentation's assets folder and makes an image prop for each, centred on `at` and scaled so its longer
 * side is a quarter of the diagram's width. Files that cannot be used are reported by name and skipped; the others still go in.
 */
export async function addImageFiles(repo: LibraryRepository, presentation: string, files: readonly File[], at: { x: number; y: number }, diagramWidth: number): Promise<AddResult> {
  const out: AddResult = { props: [], errors: [] };
  const taken = await repo.listAssets(presentation);
  const list = [...files];
  if (list.length > MAX_FILES) out.errors.push(`Only the first ${MAX_FILES} images were added.`);
  for (const file of list.slice(0, MAX_FILES)) {
    try {
      const asset = uniqueName(assetNameFor(file.name), taken);
      const bad = checkAsset(asset, new Uint8Array(await file.arrayBuffer()));
      if (bad) {
        out.errors.push(`${file.name}: ${bad}`);
        continue;
      }
      await repo.writeAsset(presentation, asset, file);
      taken.push(asset);
      const nat = await naturalSize(file);
      const k = Math.min(1, (diagramWidth * 0.25) / Math.max(nat.w, nat.h));
      const w = Math.max(8, Math.round(nat.w * k)), h = Math.max(8, Math.round(nat.h * k));
      out.props.push({ id: newPropId(), kind: "image", asset, alt: "", x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w, h });
      at = { x: at.x + 16, y: at.y + 16 }; // several files do not land exactly on top of each other
    } catch (e) {
      out.errors.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return out;
}
