import type { DirLike, FileLike } from "../../src/storage/fsRepository";

/** In-memory stand-in for FileSystemDirectoryHandle with a controllable clock. */
export class FakeDir implements DirLike {
  files = new Map<string, { data: string; lastModified: number }>();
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
  }
  async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileLike> {
    if (!this.files.has(name)) {
      if (!opts?.create) throw new DOMException("not found", "NotFoundError");
    }
    return {
      getFile: async () => {
        const f = this.files.get(name);
        if (!f) throw new DOMException("not found", "NotFoundError");
        return { text: async () => f.data, lastModified: f.lastModified };
      },
      createWritable: async () => {
        let buf = "";
        return {
          write: async (d: string) => void (buf += d),
          close: async () => {
            if (this.failWriteFor === name) throw new Error("disk full");
            this.put(name, buf);
          },
        };
      },
    };
  }
  async removeEntry(name: string) {
    if (!this.files.delete(name)) throw new DOMException("not found", "NotFoundError");
  }
}
