/**
 * "Online packs": study zips stored in a private GitHub repo (e.g. House-of-Piety/Remote),
 * listed and downloaded with a read-only fine-grained token kept on this device.
 *
 * Only api.github.com is used: it answers browsers with CORS. Release assets and LFS
 * files are served from other hosts without CORS, so they can't be fetched from a web
 * app. Files in a repo are capped at 100 MB, so big zips are split into
 * `<name>.zip.001`, `.002` … (by the repo's push-packs.py) and joined here.
 *
 * Two kinds of pack:
 *  - a **folder** of loose files (what push-packs.py makes from a zip since 2026-12-08): listed from
 *    the tree without downloading anything, and each file can be opened on its own. Files over
 *    90 MiB are split into `<name>.001`, `.002` … like the zips.
 *  - a **.zip** (older packs): only usable after downloading the whole zip.
 * GitHub can't send part of a file to a browser (the API ignores Range; raw.githubusercontent.com
 * refuses the token's CORS preflight; checked 2026-12-08), so "open online" downloads that one file.
 *
 * The app never uploads anything: it only reads the repo.
 */
import { idbDelete, kvGet, kvSet } from './idb';
import { isDocName, isJunkName, isMediaName, isSourceFolder, sourceOf, typeForName, type NamedFile } from './media';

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

/** One file of a folder pack (split files: one entry, several parts). */
export interface RemoteFile {
  /** Path in the repo, without .001 for split files. */
  path: string;
  name: string;
  size: number;
  parts: RemotePart[];
  version: string;
  /** Subfolder inside the pack ('' = the pack folder itself; "Source - X" = its source material). */
  sub: string;
}

export interface RemotePack {
  kind: 'zip' | 'folder';
  /** Path of the zip (without .001 for split packs) or of the pack's folder. */
  path: string;
  /** "Tema 1.zip", or the folder's name. */
  name: string;
  /** Folder the pack sits in ('' at the top). */
  folder: string;
  size: number;
  /** Zip packs: the zip's parts. Folder packs: []. */
  parts: RemotePart[];
  /** Folder packs: the files in it. */
  files: RemoteFile[];
  /** Folder packs: the same pack as one zip next to the folder ("<folder>.zip"), when there is one. */
  zip?: { name: string; size: number; parts: RemotePart[] };
  /** Changes whenever the content changes (joined blob SHAs). */
  version: string;
}

const PART_RE = /^(.*)\.(\d{3})$/;
/** Files that belong in a folder pack: media, sidecars and documents. */
const packFile = (name: string) => isMediaName(name) || isDocName(name) || /\.(vtt|quiz\.json)$/i.test(name);

/** Join `<x>.001 … .00n` (complete, no gaps) and whole files; a whole file wins over leftover parts. */
function joinParts(blobs: TreeEntry[], keep: (path: string) => boolean): Map<string, RemotePart[]> {
  const whole = new Map<string, RemotePart[]>();
  const split = new Map<string, Map<number, RemotePart>>();
  for (const e of blobs) {
    const part = { path: e.path, sha: e.sha, size: e.size ?? 0 };
    const m = PART_RE.exec(e.path);
    if (m && keep(m[1])) {
      const parts = split.get(m[1]) ?? new Map<number, RemotePart>();
      parts.set(Number(m[2]), part);
      split.set(m[1], parts);
    } else if (keep(e.path)) whole.set(e.path, [part]);
  }
  for (const [path, parts] of split) {
    if (whole.has(path)) continue;
    const nums = [...parts.keys()].sort((a, b) => a - b);
    if (nums[0] !== 1 || nums[nums.length - 1] !== nums.length) continue; // incomplete upload
    whole.set(path, nums.map((n) => parts.get(n)!));
  }
  return whole;
}

const split = (path: string) => {
  const slash = path.lastIndexOf('/');
  return { name: path.slice(slash + 1), folder: slash < 0 ? '' : path.slice(0, slash) };
};
const sizeOf = (parts: RemotePart[]) => parts.reduce((s, p) => s + p.size, 0);
const versionOf = (parts: RemotePart[]) => parts.map((p) => p.sha).join(',');

/**
 * Packs in a repo tree, sorted by path: every .zip (split zips joined), and every folder below the
 * top level that holds media or documents directly (a folder pack; its split files joined).
 */
export function packsFromTree(tree: TreeEntry[]): RemotePack[] {
  const blobs = tree.filter((e) => e.type === 'blob');
  const packs: RemotePack[] = [];
  for (const [path, parts] of joinParts(blobs, (p) => /\.zip$/i.test(p) && !isSourceFolder(split(p).folder))) {
    packs.push({ kind: 'zip', path, ...split(path), size: sizeOf(parts), parts, files: [], version: versionOf(parts) });
  }
  const byDir = new Map<string, RemoteFile[]>();
  const keepFile = (p: string) => {
    const { name, folder } = split(p);
    return !isJunkName(name) && (packFile(name) || isSourceFolder(folder));
  };
  for (const [path, parts] of joinParts(blobs, keepFile)) {
    const { name, folder } = split(path);
    // files of a pack's Source subfolder belong to the pack itself
    const src = sourceOf(folder);
    const dir = src.source ? src.pack : folder;
    if (!dir) continue; // loose files at the top (README etc.) are not a pack
    const files = byDir.get(dir) ?? [];
    files.push({ path, name, size: sizeOf(parts), parts, version: versionOf(parts), sub: src.source ? folder.slice(dir.length + 1) : '' });
    byDir.set(dir, files);
  }
  for (const [dir, files] of byDir) {
    if (!files.some((f) => f.sub || isMediaName(f.name) || isDocName(f.name))) continue;
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    packs.push({
      kind: 'folder',
      path: dir,
      ...split(dir),
      size: files.reduce((s, f) => s + f.size, 0),
      parts: [],
      files,
      version: files.map((f) => f.version).join(';'),
    });
  }
  // "X.zip" next to folder "X" is the same pack: show it once, as the folder, with the zip attached.
  const zips = new Map(packs.filter((p) => p.kind === 'zip').map((p) => [p.path.toLowerCase(), p]));
  const paired = new Set<RemotePack>();
  for (const p of packs) {
    if (p.kind !== 'folder') continue;
    const z = zips.get(`${p.path}.zip`.toLowerCase());
    if (!z) continue;
    p.zip = { name: z.name, size: z.size, parts: z.parts };
    paired.add(z);
  }
  return packs.filter((p) => !paired.has(p)).sort((a, b) => a.path.localeCompare(b.path));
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
    throw new RemoteError('No se pudo conectar con GitHub. ¿Tienes conexión?');
  }
  if (r.ok) return r;
  if (r.status === 401) throw new RemoteError('GitHub no ha aceptado el token (¿caducado o mal escrito?). Vuelve a conectar con un token nuevo.');
  if (r.status === 404) throw new RemoteError(`No se ha encontrado «${cfg.repo}», o el token no tiene acceso a él.`);
  if (r.status === 403 || r.status === 429) {
    const body = await r.text().catch(() => '');
    if (/rate limit/i.test(body)) throw new RemoteError('Se ha alcanzado el límite de peticiones de GitHub. Vuelve a intentarlo dentro de un rato.');
    throw new RemoteError('El token no tiene permiso para leer este repo (necesita Contents: Read-only, y puede que la organización tenga que aprobarlo).');
  }
  throw new RemoteError(`GitHub ha respondido ${r.status}.`);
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

/** The date in GitHub's answer to "last commit that touched this path"; 0 when there is none. */
export function packDateOf(commits: unknown): number {
  const d = Array.isArray(commits) ? (commits[0] as { commit?: { committer?: { date?: string } } } | undefined)?.commit?.committer?.date : undefined;
  return d ? Date.parse(d) || 0 : 0;
}

const KEY_DATES = 'remotePackDates';
/**
 * When each pack was added or last changed in the repo (pack path → ms). The file list has no dates, so each pack
 * costs one small request; the answer is kept on the device until the pack's content changes.
 */
export async function loadPackDates(cfg: RemoteConfig, packs: RemotePack[]): Promise<Record<string, number>> {
  const saved = (await kvGet<Record<string, { version: string; at: number }>>(KEY_DATES).catch(() => undefined)) ?? {};
  const key = (p: RemotePack) => `${cfg.repo}|${p.path}`;
  const todo = packs.filter((p) => saved[key(p)]?.version !== p.version);
  const next = async (): Promise<void> => {
    const p = todo.shift();
    if (!p) return;
    const path = p.kind === 'zip' ? (p.parts[0]?.path ?? p.path) : p.path;
    const at = packDateOf(await (await api(cfg, `/repos/${cfg.repo}/commits?per_page=1&path=${encodeURIComponent(path)}`)).json());
    if (at) saved[key(p)] = { version: p.version, at };
    return next();
  };
  const fresh = todo.length > 0;
  try {
    await Promise.all([next(), next(), next(), next(), next(), next()]);
  } finally {
    if (fresh) await kvSet(KEY_DATES, saved).catch(() => undefined);
  }
  return Object.fromEntries(packs.map((p) => [p.path, saved[key(p)]?.at ?? 0]));
}

interface Sink {
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<Blob>;
  abort(): Promise<void>;
}

const TMP_DIR = 'remote-download';
let active = 0;
/** A download is running (its temporary file must not be removed). */
export const remoteBusy = () => active > 0;
/** Files opened online (not kept): removed when the app starts next time. */
const CACHE_DIR = 'remote-cache';

/** Write straight to a private OPFS file where the browser can (no big Blob in memory); else collect in memory. */
async function makeSink(dirName = TMP_DIR, type = 'application/zip'): Promise<Sink> {
  const proto = (globalThis as unknown as { FileSystemFileHandle?: { prototype: object } }).FileSystemFileHandle?.prototype;
  if (proto && 'createWritable' in proto) {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle(dirName, { create: true });
      const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.bin`;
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
    finish: async () => new Blob(chunks, { type }),
    abort: async () => void (chunks.length = 0),
  };
}

/** Remove downloads left in the temporary OPFS folder (and, with `cache`, files opened online). */
export async function clearRemoteTemp(cache = false) {
  for (const d of cache ? [TMP_DIR, CACHE_DIR] : [TMP_DIR]) {
    try {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(d, { recursive: true });
    } catch {
      /* nothing there */
    }
  }
}

/** Download a pack (joining split parts) as a File. `onProgress` gets 0–1. */
export async function downloadPack(cfg: RemoteConfig, pack: RemotePack, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<File> {
  return downloadParts(cfg, pack.parts, pack.name, 'application/zip', TMP_DIR, onProgress, signal);
}

async function downloadParts(
  cfg: RemoteConfig,
  parts: RemotePart[],
  name: string,
  type: string,
  dir: string,
  onProgress?: (p: number) => void,
  signal?: AbortSignal,
): Promise<File> {
  active++;
  const sink = await makeSink(dir, type).catch((e) => {
    active--;
    throw e;
  });
  const total = sizeOf(parts) || 1;
  let done = 0;
  try {
    for (const part of parts) {
      const r = await api(cfg, `/repos/${cfg.repo}/git/blobs/${part.sha}`, 'application/vnd.github.raw', signal);
      if (!r.body) throw new RemoteError('GitHub ha devuelto una respuesta vacía.');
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
      if (part.size && got !== part.size) throw new RemoteError(`«${part.path}» ha llegado incompleto (${got} de ${part.size} bytes).`);
    }
    const blob = await sink.finish();
    return new File([blob], name, { type });
  } catch (e) {
    await sink.abort();
    throw e;
  } finally {
    active--;
  }
}

const typeOf = typeForName;

/** Files opened online this session, by version: opening one again doesn't download it again. */
const opened = new Map<string, Promise<File>>();
const progressOf = new Map<string, Set<(p: number) => void>>();

/** Download one file of a folder pack (cached for this session, in a temporary OPFS file when possible). */
export function fetchRemoteFile(cfg: RemoteConfig, file: RemoteFile, onProgress?: (p: number) => void): Promise<File> {
  const key = file.version;
  if (onProgress) progressOf.set(key, (progressOf.get(key) ?? new Set()).add(onProgress));
  let p = opened.get(key);
  if (!p) {
    p = downloadParts(cfg, file.parts, file.name, typeOf(file.name), CACHE_DIR, (x) => progressOf.get(key)?.forEach((f) => f(x)));
    p.catch(() => opened.delete(key)).finally(() => progressOf.delete(key));
    opened.set(key, p);
  }
  return p;
}

/** The cached copies were removed: download again next time. */
export function forgetRemoteCache() {
  opened.clear();
}

/** Already downloaded this session (opens instantly). */
export const isFetched = (file: RemoteFile) => opened.has(file.version);

/** A folder pack's files as NamedFiles (folder = the pack's name); nothing is downloaded until `get()`. */
export function remoteNamedFiles(cfg: RemoteConfig, pack: RemotePack): NamedFile[] {
  return pack.files.map((f) => ({ name: f.name, folder: f.sub ? `${pack.name}/${f.sub}` : pack.name, size: f.size, get: () => fetchRemoteFile(cfg, f) }));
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

const KEY_FILES = 'remoteKeptFiles';
/** Folder packs: "<repo>|<file path>" → version of the copy kept in app (to offer updates of single files). */
export const loadKeptVersions = async () => (await kvGet<Record<string, string>>(KEY_FILES)) ?? {};
export async function markKeptVersions(cfg: RemoteConfig, files: RemoteFile[]) {
  const all = await loadKeptVersions();
  for (const f of files) all[`${cfg.repo}|${f.path}`] = f.version;
  await kvSet(KEY_FILES, all);
}
