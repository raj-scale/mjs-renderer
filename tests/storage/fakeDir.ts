import type { DirLike, FileLike } from "../../src/storage/fsRepository";

/** In-memory stand-in for FileSystemDirectoryHandle with a controllable clock. */
export class FakeDir implements DirLike {
  files = new Map<string, { data: string; lastModified: number; bytes?: Uint8Array }>();
  dirs = new Map<string, FakeDir>();
  clock = 1000;
  failWriteFor: string | null = null;

  tick() {
    return ++this.clock;
  }
  /** Simulates an edit made outside the app. */
  put(name: string, data: string) {
    this.files.set(name, { data, lastModified: this.tick() });
  }
  async *values() {
    for (const name of this.files.keys()) yield { kind: "file" as const, name };
    for (const name of this.dirs.keys()) yield { kind: "directory" as const, name };
  }
  async getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirLike> {
    let d = this.dirs.get(name);
    if (!d) {
      if (!opts?.create) throw new DOMException("not found", "NotFoundError");
      this.dirs.set(name, (d = new FakeDir()));
    }
    return d;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileLike> {
    if (!this.files.has(name)) {
      if (!opts?.create) throw new DOMException("not found", "NotFoundError");
    }
    return {
      getFile: async () => {
        const f = this.files.get(name);
        if (!f) throw new DOMException("not found", "NotFoundError");
        return { text: async () => f.data, arrayBuffer: async () => (f.bytes ?? new TextEncoder().encode(f.data)).slice().buffer, lastModified: f.lastModified };
      },
      createWritable: async () => {
        let buf = "";
        let bytes: Uint8Array | undefined;
        return {
          write: async (d: string | Uint8Array) => void (typeof d === "string" ? (buf += d) : (bytes = d)),
          close: async () => {
            if (this.failWriteFor === name) throw new Error("disk full");
            this.put(name, buf);
            if (bytes) this.files.get(name)!.bytes = bytes;
          },
        };
      },
    };
  }
  async removeEntry(name: string, _opts?: { recursive?: boolean }) {
    if (this.dirs.delete(name)) return;
    if (!this.files.delete(name)) throw new DOMException("not found", "NotFoundError");
  }
}
