/**
 * "Online packs": study zips stored in a private GitHub repo (e.g. House-of-Piety/Remote),
 * listed and downloaded with a read-only fine-grained token kept on this device.
 *
 * Only api.github.com is used: it answers browsers with CORS. Release assets and LFS
 * files are served from other hosts without CORS, so they can't be fetched from a web
 * app. Files in a repo are capped at 100 MB, so big zips are split into
 * `<name>.zip.001`, `.002` … (by the repo's push-packs.py) and joined here.
 *
 * The app never uploads anything: it only reads the repo.
 */
import { idbDelete, kvGet, kvSet } from './idb';

export interface RemoteConfig {
  /** "owner/name" */
  repo: string;
  token: string;
}

export interface TreeEntry {
  path: string;
  type: string;
  sha: string;
  size?: number;
}

export interface RemotePart {
  path: string;
  sha: string;
  size: number;
}

export interface RemotePack {
  /** Path of the zip in the repo (without .001 for split packs). */
  path: string;
  /** File name, e.g. "Tema 1.zip". */
  name: string;
  /** Folder inside the repo ('' at the top). */
  folder: string;
  size: number;
  parts: RemotePart[];
  /** Changes whenever the content changes (joined blob SHAs). */
  version: string;
}

const PART_RE = /^(.*\.zip)\.(\d{3})$/i;

/** Zips and complete split zips (.001 … .00n with no gaps) in a repo tree, sorted by path. */
export function packsFromTree(tree: TreeEntry[]): RemotePack[] {
  const whole = new Map<string, RemotePart>();
  const split = new Map<string, Map<number, RemotePart>>();
  for (const e of tree) {
    if (e.type !== 'blob') continue;
    const part = { path: e.path, sha: e.sha, size: e.size ?? 0 };
    const m = PART_RE.exec(e.path);
    if (m) {
      const parts = split.get(m[1]) ?? new Map<number, RemotePart>();
      parts.set(Number(m[2]), part);
      split.set(m[1], parts);
    } else if (/\.zip$/i.test(e.path)) whole.set(e.path, part);
  }
  const packs: RemotePack[] = [];
  const add = (path: string, parts: RemotePart[]) => {
    const slash = path.lastIndexOf('/');
    packs.push({
      path,
      name: path.slice(slash + 1),
      folder: slash < 0 ? '' : path.slice(0, slash),
      size: parts.reduce((s, p) => s + p.size, 0),
      parts,
      version: parts.map((p) => p.sha).join(','),
    });
  };
  for (const [path, p] of whole) add(path, [p]);
  for (const [path, parts] of split) {
    if (whole.has(path)) continue;
    const nums = [...parts.keys()].sort((a, b) => a - b);
    if (nums[0] !== 1 || nums[nums.length - 1] !== nums.length) continue; // incomplete upload
    add(path, nums.map((n) => parts.get(n)!));
  }
  return packs.sort((a, b) => a.path.localeCompare(b.path));
}

export const validRepo = (s: string) => /^[\w.-]+\/[\w.-]+$/.test(s.trim());

export class RemoteError extends Error {}

async function api(cfg: RemoteConfig, path: string, accept = 'application/vnd.github+json', signal?: AbortSignal): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`https://api.github.com${path}`, {
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store',
      signal,
    });
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') throw e;
    throw new RemoteError('Couldn’t reach GitHub. Are you online?');
  }
  if (r.ok) return r;
  if (r.status === 401) throw new RemoteError('GitHub didn’t accept the token (expired or mistyped?). Connect again with a new token.');
  if (r.status === 404) throw new RemoteError(`“${cfg.repo}” wasn’t found, or the token has no access to it.`);
  if (r.status === 403 || r.status === 429) {
    const body = await r.text().catch(() => '');
    if (/rate limit/i.test(body)) throw new RemoteError('GitHub’s rate limit was reached. Try again in a while.');
    throw new RemoteError('The token isn’t allowed to read this repo (it needs Contents: Read-only, and the organisation may have to approve it).');
  }
  throw new RemoteError(`GitHub answered ${r.status}.`);
}

/** List the packs on the repo's default branch. */
export async function listPacks(cfg: RemoteConfig): Promise<RemotePack[]> {
  const repo = (await (await api(cfg, `/repos/${cfg.repo}`)).json()) as { default_branch: string };
  const tree = (await (await api(cfg, `/repos/${cfg.repo}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`)).json()) as {
    tree: TreeEntry[];
    truncated?: boolean;
  };
  return packsFromTree(tree.tree);
}

interface Sink {
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<Blob>;
  abort(): Promise<void>;
}

const TMP_DIR = 'remote-download';

/** Write straight to a private OPFS file where the browser can (no big Blob in memory); else collect in memory. */
async function makeSink(): Promise<Sink> {
  const proto = (globalThis as unknown as { FileSystemFileHandle?: { prototype: object } }).FileSystemFileHandle?.prototype;
  if (proto && 'createWritable' in proto) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(TMP_DIR, { create: true });
      const name = `${Date.now()}.zip`;
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await (fh as unknown as { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
      return {
        write: (c) => w.write(c),
        finish: async () => {
          await w.close();
          return fh.getFile();
        },
        abort: async () => {
          await w.abort().catch(() => undefined);
          await dir.removeEntry(name).catch(() => undefined);
        },
      };
    } catch {
      /* fall through to memory */
    }
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  return {
    write: async (c) => void chunks.push(c),
    finish: async () => new Blob(chunks, { type: 'application/zip' }),
    abort: async () => void (chunks.length = 0),
  };
}

/** Remove downloads left in the temporary OPFS folder. */
export async function clearRemoteTemp() {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(TMP_DIR, { recursive: true });
  } catch {
    /* nothing there */
  }
}

/** Download a pack (joining split parts) as a File. `onProgress` gets 0–1. */
export async function downloadPack(cfg: RemoteConfig, pack: RemotePack, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<File> {
  const sink = await makeSink();
  const total = pack.size || 1;
  let done = 0;
  try {
    for (const part of pack.parts) {
      const r = await api(cfg, `/repos/${cfg.repo}/git/blobs/${part.sha}`, 'application/vnd.github.raw', signal);
      if (!r.body) throw new RemoteError('Empty answer from GitHub.');
      const reader = r.body.getReader();
      let got = 0;
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        got += value.byteLength;
        done += value.byteLength;
        await sink.write(value as Uint8Array<ArrayBuffer>);
        onProgress?.(Math.min(1, done / total));
      }
      if (part.size && got !== part.size) throw new RemoteError(`“${part.path}” arrived incomplete (${got} of ${part.size} bytes).`);
    }
    const blob = await sink.finish();
    return new File([blob], pack.name, { type: 'application/zip' });
  } catch (e) {
    await sink.abort();
    throw e;
  }
}

// ---------------------------------------------------------------- settings on this device

const KEY_CFG = 'remoteConfig';
const KEY_DONE = 'remoteDownloaded';

export const loadRemoteConfig = () => kvGet<RemoteConfig>(KEY_CFG);
export const saveRemoteConfig = (cfg: RemoteConfig | null) => (cfg ? kvSet(KEY_CFG, cfg) : idbDelete('kv', KEY_CFG));

/** pack path → version that was downloaded */
export const loadDownloaded = async () => (await kvGet<Record<string, string>>(KEY_DONE)) ?? {};
export async function markDownloaded(pack: RemotePack) {
  const all = await loadDownloaded();
  all[pack.path] = pack.version;
  await kvSet(KEY_DONE, all);
}
