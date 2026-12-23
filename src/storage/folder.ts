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
/** The project root (Phase 49) is remembered under its own key. */
export const PROJECT_KEY = "projectRoot";
/** The shared image folder a project uses is remembered per project (by its folder name), since the browser cannot store a path. */
export const imagesKey = (project: string) => `imageFolder:${project}`;

export const isSupported = () => typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === "function";

export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
  return picker.call(window, { mode: "readwrite", id: "diagram-player" });
}

export async function saveFolder(h: FileSystemDirectoryHandle, key = KEY) {
  await (await db()).put("kv", h, key);
}

export async function loadFolder(key = KEY): Promise<FileSystemDirectoryHandle | undefined> {
  return (await db()).get("kv", key);
}

export async function forgetFolder(key = KEY) {
  await (await db()).delete("kv", key);
}

/** "granted" means the app can read and write now; "prompt" needs requestAccess from a click. */
export async function folderPermission(h: FileSystemDirectoryHandle): Promise<PermissionState> {
  return (h as unknown as PermissionHandle).queryPermission({ mode: "readwrite" });
}

/** Must be called from a user gesture (e.g. a button click). */
export async function requestAccess(h: FileSystemDirectoryHandle): Promise<boolean> {
  return (await (h as unknown as PermissionHandle).requestPermission({ mode: "readwrite" })) === "granted";
}

/** Makes (or opens, when it is there already) a folder called `name` inside `parent`. */
export async function createChildFolder(parent: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle> {
  return parent.getDirectoryHandle(name, { create: true });
}
