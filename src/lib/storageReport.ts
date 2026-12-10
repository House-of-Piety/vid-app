/**
 * Where the app's storage goes, and clean-up of what no kept file accounts for:
 * folders in OPFS `imports/` without a record (a "Keep in app" cut short, e.g. iOS closing the app mid-copy),
 * stray files inside a kept item's folder, `importBlobs` without a record, and remote download / open-online copies.
 */
import { openDb } from './idb';
import { extOf } from './media';
import { importsInProgress, type ImportedItem } from './importStore';
import { forgetRemoteCache, remoteBusy } from './remote';

export interface StorageReport {
  /** Browser's own figure (everything: files, databases, offline copy of the app). */
  usage: number;
  quota: number;
  /** Files of kept items, as found on disk. */
  kept: number;
  /** Bytes that can be removed safely (see `cleanStorage`). */
  leftovers: number;
  /** Files opened online (removed at the next start anyway). */
  remoteCache: number;
}

const IMPORTS = 'imports';
const REMOTE = ['remote-download', 'remote-cache'];

type Dir = FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]> };

async function opfs(): Promise<Dir | null> {
  try {
    return ((await navigator.storage?.getDirectory?.()) as Dir) ?? null;
  } catch {
    return null;
  }
}

async function sizeOf(h: FileSystemHandle): Promise<number> {
  if (h.kind === 'file') {
    try {
      return (await (h as FileSystemFileHandle).getFile()).size;
    } catch {
      return 0;
    }
  }
  let n = 0;
  for await (const [, c] of (h as Dir).entries()) n += await sizeOf(c);
  return n;
}

/** Kept records straight from IndexedDB; throws (rather than returning []) so a read error never deletes kept files. */
async function keptRecords(): Promise<ImportedItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('imports').objectStore('imports').getAll();
    req.onsuccess = () => resolve(req.result as ImportedItem[]);
    req.onerror = () => reject(req.error);
  });
}

async function blobKeys(): Promise<IDBValidKey[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('importBlobs').objectStore('importBlobs').getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function blobSize(key: IDBValidKey): Promise<number> {
  const db = await openDb();
  return new Promise((resolve) => {
    const req = db.transaction('importBlobs').objectStore('importBlobs').get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined)?.size ?? 0);
    req.onerror = () => resolve(0);
  });
}

const storedNames = (it: ImportedItem) => new Set(it.files.map((f) => `${f.role}.${extOf(f.name) || 'bin'}`));

interface Scan {
  report: StorageReport;
  remove: (() => Promise<void>)[];
}

async function scan(withRemote: boolean): Promise<Scan> {
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  const report: StorageReport = { usage: est?.usage ?? 0, quota: est?.quota ?? 0, kept: 0, leftovers: 0, remoteCache: 0 };
  const remove: (() => Promise<void>)[] = [];
  const items = await keptRecords();
  const byId = new Map(items.map((i) => [i.id, i]));

  const root = await opfs();
  if (root) {
    const imports = (await root.getDirectoryHandle(IMPORTS).catch(() => null)) as Dir | null;
    if (imports) {
      for await (const [id, h] of imports.entries()) {
        if (importsInProgress.has(id)) continue;
        const item = byId.get(id);
        if (!item || item.backend === 'idb' || h.kind !== 'directory') {
          report.leftovers += await sizeOf(h);
          remove.push(() => imports.removeEntry(id, { recursive: true }));
          continue;
        }
        const want = storedNames(item);
        for await (const [name, f] of (h as Dir).entries()) {
          const n = await sizeOf(f);
          if (want.has(name)) report.kept += n;
          else {
            report.leftovers += n;
            remove.push(() => (h as Dir).removeEntry(name, { recursive: true }));
          }
        }
      }
    }
    // the app keeps nothing else in OPFS: anything more at the top level is a leftover
    for await (const [name, h] of root.entries()) {
      if (name === IMPORTS || REMOTE.includes(name)) continue;
      report.leftovers += await sizeOf(h);
      remove.push(() => root.removeEntry(name, { recursive: true }));
    }
    for (const d of REMOTE) {
      const h = await root.getDirectoryHandle(d).catch(() => null);
      if (!h) continue;
      const n = await sizeOf(h);
      if (d === 'remote-cache') report.remoteCache += n;
      else report.leftovers += n;
      if (withRemote && !remoteBusy())
        remove.push(async () => {
          await root.removeEntry(d, { recursive: true });
          if (d === 'remote-cache') forgetRemoteCache();
        });
    }
  }

  for (const key of await blobKeys().catch(() => [] as IDBValidKey[])) {
    const id = String(key).split('/')[0];
    const item = byId.get(id);
    const n = await blobSize(key);
    if (item && item.backend === 'idb') report.kept += n;
    else if (!importsInProgress.has(id)) {
      report.leftovers += n;
      remove.push(async () => {
        const db = await openDb();
        await new Promise<void>((resolve) => {
          const tx = db.transaction('importBlobs', 'readwrite');
          tx.objectStore('importBlobs').delete(key);
          tx.oncomplete = tx.onerror = () => resolve();
        });
      });
    }
  }
  return { report, remove };
}

export async function storageReport(): Promise<StorageReport | null> {
  try {
    return (await scan(false)).report;
  } catch {
    return null;
  }
}

/**
 * Remove leftovers and files opened online. Call only while nothing is playing from an online file
 * (Home is shown, so the player is closed). Returns the bytes freed.
 */
export async function cleanStorage(): Promise<number> {
  const before = await scan(true);
  for (const r of before.remove) await r().catch(() => undefined);
  const after = await scan(false);
  return Math.max(0, before.report.leftovers + before.report.remoteCache - after.report.leftovers - after.report.remoteCache);
}
