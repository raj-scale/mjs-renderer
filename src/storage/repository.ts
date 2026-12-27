import type { Presentation, SourceKind } from "../model/presentation";

export type EntryStatus =
  | "ok"
  | "no-metadata" // lone .mmd: opens as a presentation with no groups
  | "missing-source" // valid .json without its diagram file (.mmd or .svg)
  | "unreadable"; // .json is invalid JSON, fails the schema, or has an unknown formatVersion; or the files disagree about the format

export interface LibraryEntry {
  name: string;
  /** Which kind of diagram file the entry has. */
  source: SourceKind;
  status: EntryStatus;
  /** Human-readable detail for non-ok statuses. */
  message?: string;
  groupCount: number;
  /** A walkthrough slide (Phase 75). */
  walkthrough?: true;
  /** Keywords from the slide's metadata (Phase 50). */
  tags?: string[];
  /** Newest lastModified of the entry's files, epoch ms. */
  lastModified: number;
}

export interface Loaded {
  presentation: Presentation;
  /** Pass back to `save` to detect changes made outside the app. */
  lastModified: number;
}

export type LibraryErrorCode = "name-invalid" | "name-taken" | "not-found" | "missing-source" | "unreadable" | "conflict" | "asset-invalid";

export class LibraryError extends Error {
  constructor(public code: LibraryErrorCode, message: string) {
    super(message);
    this.name = "LibraryError";
  }
}

export interface LibraryRepository {
  /** Entries sorted by lastModified, newest first. */
  list(): Promise<LibraryEntry[]>;
  /** Throws LibraryError "not-found", "missing-source" or "unreadable". */
  get(name: string): Promise<Loaded>;
  /** Name comparison is case-insensitive. */
  exists(name: string): Promise<boolean>;
  /** Throws "name-invalid" or "name-taken". Returns the new lastModified. */
  create(p: Presentation): Promise<number>;
  /** Overwrites an existing presentation. Throws "conflict" if the files changed since `expectedLastModified`. */
  save(p: Presentation, expectedLastModified: number): Promise<number>;
  /** Removes the presentation's files and its assets folder. Deleting something that does not exist is not an error. */
  delete(name: string): Promise<void>;
  /** The image files a presentation holds for its props (Phase 24); empty when there are none. */
  listAssets(name: string): Promise<string[]>;
  /** Throws "not-found" when the presentation or the file does not exist. */
  readAsset(name: string, file: string): Promise<Blob>;
  /** Stores an image, replacing one of the same name. Throws "asset-invalid" for a bad name, size or content, "not-found" for no such presentation. */
  writeAsset(name: string, file: string, data: Blob): Promise<void>;
  deleteAsset(name: string, file: string): Promise<void>;
}
