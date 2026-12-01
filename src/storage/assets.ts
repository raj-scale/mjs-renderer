import { IMAGE_FILE_RE } from "../model/effects";

/** Largest image accepted for a prop. Big images stall the presentation window and every message that carries them. */
export const MAX_ASSET_BYTES = 8 * 1024 * 1024;

export const assetsFolder = (name: string) => `${name}.assets`;

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
export const mimeOf = (file: string) => MIME[file.slice(file.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** The image format the bytes really are, from their first bytes, or null. The file name alone is never trusted. */
export function sniffImage(b: Uint8Array): "png" | "jpeg" | "gif" | "webp" | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}

/** A message for an image that cannot be used as a prop, or null. */
export function checkAsset(file: string, bytes: Uint8Array): string | null {
  if (!IMAGE_FILE_RE.test(file)) return "Use a png, jpeg, gif or webp file name without a folder, up to 100 characters.";
  if (bytes.byteLength === 0) return "The image is empty.";
  if (bytes.byteLength > MAX_ASSET_BYTES) return `The image is larger than ${MAX_ASSET_BYTES / 1024 / 1024} MB.`;
  const real = sniffImage(bytes);
  if (!real) return "That is not a png, jpeg, gif or webp image.";
  const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase().replace("jpg", "jpeg");
  if (real !== ext) return `The file is named .${ext} but is a ${real} image.`;
  return null;
}
