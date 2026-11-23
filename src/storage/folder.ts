import { openDB } from "idb";

/** Chromium File System Access API pieces that lib.dom does not declare. */
interface PermissionHandle {
  queryPermission(d: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(d: { mode: "readwrite" }): Promise<PermissionState>;
}
type Picker = (opts?: { mode?: "readwrite"; id?: string }) => Promise<FileSystemDirectoryHandle>;

const db = () =>
  openDB("diagram-player-settings", 1, { upgrade: (d) => void d.createObjectStore("kv") });
const KEY = "libraryFolder";

export const isSupported = () => typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === "function";

export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
  return picker.call(window, { mode: "readwrite", id: "diagram-player" });
}

export async function saveFolder(h: FileSystemDirectoryHandle) {
  await (await db()).put("kv", h, KEY);
}

export async function loadFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  return (await db()).get("kv", KEY);
}

export async function forgetFolder() {
  await (await db()).delete("kv", KEY);
}

/** "granted" means the app can read and write now; "prompt" needs requestAccess from a click. */
export async function folderPermission(h: FileSystemDirectoryHandle): Promise<PermissionState> {
  return (h as unknown as PermissionHandle).queryPermission({ mode: "readwrite" });
}

/** Must be called from a user gesture (e.g. a button click). */
export async function requestAccess(h: FileSystemDirectoryHandle): Promise<boolean> {
  return (await (h as unknown as PermissionHandle).requestPermission({ mode: "readwrite" })) === "granted";
}
