/*
  An Origin Private File System in memory, as much of it as src/shared/opfs.js uses: directories, files read as
  File, written whole through createWritable. `installFakeOpfs()` puts it on `navigator.storage` and returns the root.
*/
class FakeDirectory {
  constructor() { this._entries = new Map(); this.kind = "directory"; }
  async getDirectoryHandle(name, { create = false } = {}) {
    let entry = this._entries.get(name);
    if (!entry) {
      if (!create) throw Object.assign(new Error(`${name} not found`), { name: "NotFoundError" });
      entry = new FakeDirectory();
      this._entries.set(name, entry);
    }
    if (!(entry instanceof FakeDirectory)) throw Object.assign(new Error(`${name} is a file`), { name: "TypeMismatchError" });
    return entry;
  }
  async getFileHandle(name, { create = false } = {}) {
    let entry = this._entries.get(name);
    if (!entry) {
      if (!create) throw Object.assign(new Error(`${name} not found`), { name: "NotFoundError" });
      entry = new FakeFile(name);
      this._entries.set(name, entry);
    }
    if (!(entry instanceof FakeFile)) throw Object.assign(new Error(`${name} is a directory`), { name: "TypeMismatchError" });
    return entry;
  }
  async removeEntry(name) {
    if (!this._entries.delete(name)) throw Object.assign(new Error(`${name} not found`), { name: "NotFoundError" });
  }
  async *entries() {
    for (const entry of this._entries) yield entry;
  }
  async *keys() {
    for (const name of this._entries.keys()) yield name;
  }
  async *values() {
    for (const entry of this._entries.values()) yield entry;
  }
  /** Every file below, by path, for assertions. */
  paths(prefix = "") {
    return [...this._entries].flatMap(([name, e]) => (e instanceof FakeDirectory ? e.paths(`${prefix}${name}/`) : [`${prefix}${name}`])).sort();
  }
}

class FakeFile {
  constructor(name) { this.name = name; this.bytes = new Uint8Array(0); this.kind = "file"; }
  async getFile() { return new File([this.bytes], this.name); }
  async createWritable() {
    const parts = [];
    return {
      write: async (data) => { parts.push(data instanceof Uint8Array ? data : new Uint8Array(await new Blob([data]).arrayBuffer())); },
      close: async () => { this.bytes = new Uint8Array(await new Blob(parts).arrayBuffer()); },
    };
  }
}

export function installFakeOpfs() {
  const root = new FakeDirectory();
  Object.defineProperty(globalThis, "navigator", { value: { ...(globalThis.navigator ?? {}), storage: { getDirectory: async () => root } }, configurable: true, writable: true });
  return root;
}
