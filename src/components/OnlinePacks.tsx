import { durationOf, fmtDuration, totalsLine, useDurations } from '../lib/durations';
import { useEffect, useMemo, useState } from 'react';
import { baseOf, docsFrom, formatBytes, groupFiles, isMediaName, isPackDoc, isPdfName, isQuizName, isSourceFolder, kindLabel, matchPdfs, sourceOf, type MediaItem, type NamedFile } from '../lib/media';
import { normalizeName } from '../lib/resume';
import { displayTitle } from '../lib/cover';
import {
  deleteImported,
  importedToDoc,
  importedToMedia,
  isDocItem,
  replaceSidecars,
  type ImportedItem,
  type Role,
} from '../lib/importStore';
import {
  clearRemoteTemp,
  downloadPack,
  fetchRemoteFile,
  isFetched,
  listPacks,
  loadDownloaded,
  loadKeptVersions,
  loadRemoteConfig,
  markDownloaded,
  markKeptVersions,
  remoteNamedFiles,
  saveRemoteConfig,
  validRepo,
  type RemoteConfig,
  type RemoteFile,
  type RemotePack,
} from '../lib/remote';
import { cacheQuiz } from '../lib/quiz/store';
import { saveFile } from '../lib/zipMedia';
import type { Quiz } from '../lib/quiz/types';
import { Icon } from './Icons';
import { PackView, sidecarList, type PackRow, type TypeFilter } from './PackView';

interface Props {
  visible: boolean;
  /** Unpack a downloaded zip into "Kept in app". `onProgress` gets 0–1. Returns how many files were kept. */
  keepZip: (zip: File, onProgress: (p: number) => void) => Promise<number>;
  /** Keep media + documents (already kept ones skipped). */
  keepPack: (media: MediaItem[], docs: NamedFile[], onProgress: (p: number) => void) => Promise<number>;
  kept: ImportedItem[];
  onOpen: (item: MediaItem) => void;
  onOpenDoc: (doc: NamedFile) => void;
  onStudy: (quiz: Quiz, warnings: string[], item?: MediaItem) => void;
  onQuizzesChanged: () => Promise<void>;
  onMessage: (m: string) => void;
  /** Home's type filter. */
  filter?: TypeFilter;
  /** Search: only packs whose name or files contain all these words. */
  query?: string;
  /** Hide the section heading (Home's Online tab has its own). */
  bare?: boolean;
}

/** Every word of the query appears in the text (accents and case ignored). */
export function matchesQuery(text: string, query: string): boolean {
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const t = norm(text);
  return norm(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}

type Busy = { key: string; label: string; p: number };

const sameName = (a: string, b: string) => normalizeName(a) === normalizeName(b);

/** Which sidecar of a media file a file is (by name). */
function roleOf(name: string): Exclude<Role, 'media'> | null {
  const l = name.toLowerCase();
  if (l.endsWith('.chapters.vtt')) return 'chapters';
  if (l.endsWith('.vtt')) return 'captions';
  if (l.endsWith('.quiz.json')) return 'quiz';
  if (l.endsWith('.pdf')) return 'pdf';
  return null;
}

/** "Online packs": study packs in a private GitHub repo — browse, open one file online, keep, update. */
export function OnlinePacks({ visible, keepZip, keepPack, kept, onOpen, onOpenDoc, onStudy, onQuizzesChanged, onMessage, filter = 'all', query = '', bare }: Props) {
  const [cfg, setCfg] = useState<RemoteConfig | null | undefined>(undefined);
  const [form, setForm] = useState<{ repo: string; token: string } | null>(null);
  const [packs, setPacks] = useState<RemotePack[] | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);

  useEffect(() => {
    void loadRemoteConfig().then((c) => setCfg(c ?? null));
    void loadDownloaded().then(setDone);
    void loadKeptVersions().then(setVersions);
    void clearRemoteTemp(true); // files opened online last time
  }, []);

  async function refresh(c = cfg) {
    if (!c) return;
    setLoading(true);
    setError(null);
    try {
      setPacks(await listPacks(c));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  // List once the home screen is shown with a connected repo (only when online).
  useEffect(() => {
    if (visible && cfg && packs === null && !loading && navigator.onLine) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, cfg]);

  async function connect() {
    if (!form) return;
    const c = { repo: form.repo.trim(), token: form.token.trim() };
    if (!validRepo(c.repo)) return setError('Enter the repo as owner/name, e.g. House-of-Piety/Remote.');
    if (!c.token) return setError('Paste the token.');
    setLoading(true);
    setError(null);
    try {
      const list = await listPacks(c);
      await saveRemoteConfig(c);
      setCfg(c);
      setPacks(list);
      setForm(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function disconnect() {
    if (!confirm('Disconnect the repo and delete the token from this device? Packs you kept stay in Kept in app.')) return;
    await saveRemoteConfig(null);
    setCfg(null);
    setPacks(null);
    setError(null);
  }

  /** Old-style zip pack: download the whole zip into Kept in app. */
  async function getZip(pack: RemotePack) {
    if (!cfg) return;
    setBusy({ key: pack.path, label: 'Downloading', p: 0 });
    try {
      const zip = await downloadPack(cfg, pack, (p) => setBusy({ key: pack.path, label: 'Downloading', p }));
      setBusy({ key: pack.path, label: 'Saving', p: 0 });
      const n = await keepZip(zip, (p) => setBusy({ key: pack.path, label: 'Saving', p }));
      await markDownloaded(pack);
      setDone(await loadDownloaded());
      onMessage(`“${pack.name}” downloaded: ${n === 1 ? '1 file' : `${n} files`} now in Kept in app (works offline).`);
    } catch (e) {
      onMessage(`Couldn’t download “${pack.name}”: ${e instanceof Error ? e.message : e}`);
    } finally {
      await clearRemoteTemp();
      setBusy(null);
    }
  }

  const byFolder = useMemo(() => {
    const m = new Map<string, RemotePack[]>();
    const q = query.trim();
    for (const p of packs ?? []) {
      if (q && !matchesQuery([p.name, p.folder, ...(p.files ?? []).map((f) => f.name)].join(' '), q)) continue;
      m.set(p.folder, [...(m.get(p.folder) ?? []), p]);
    }
    return [...m.entries()];
  }, [packs, query]);

  if (cfg === undefined) return null;

  return (
    <section>
      <h2 className={bare ? 'bare-h2' : ''}>
        {!bare && 'Online packs'}
        {cfg && (
          <>
            <button className="linkish small" onClick={() => void refresh()} disabled={loading || !!busy}>
              {loading ? 'Loading…' : 'Refresh'}
            </button>
            <button className="linkish small" onClick={() => void disconnect()} disabled={!!busy}>
              Disconnect
            </button>
          </>
        )}
      </h2>

      {!cfg && !form && (
        <p className="muted small">
          Browse and download study packs from your private GitHub repo.{' '}
          <button className="linkish small" onClick={() => setForm({ repo: 'House-of-Piety/Remote', token: '' })}>
            Connect a repo
          </button>
        </p>
      )}

      {form && (
        <form
          className="remote-form"
          onSubmit={(e) => {
            e.preventDefault();
            void connect();
          }}
        >
          <label>
            <span className="small muted">Repo (owner/name)</span>
            <input value={form.repo} onChange={(e) => setForm({ ...form, repo: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </label>
          <label>
            <span className="small muted">Access token (fine-grained, Contents: Read-only, only this repo)</span>
            <input
              type="password"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <p className="muted small">The token is stored only on this device and is sent only to api.github.com. The app never uploads anything.</p>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? 'Checking…' : 'Connect'}
            </button>
            <button className="btn" type="button" onClick={() => (setForm(null), setError(null))}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <p className="remote-error small">{error}</p>}

      {cfg && packs && packs.length === 0 && <p className="muted small">No packs in {cfg.repo} yet.</p>}
      {cfg && packs && packs.length > 0 && byFolder.length === 0 && query.trim() && <p className="muted small">No online pack matches “{query.trim()}”.</p>}
      {cfg && !packs && !loading && !error && <p className="muted small">Connected to {cfg.repo}. Tap Refresh to list the packs.</p>}

      {cfg &&
        byFolder.map(([folder, list]) => (
          <div key={folder} className="pack-group">
            {folder && (
              <h3 className="pack-group-title">
                <Icon name="cloud" size={16} /> {folder}
              </h3>
            )}
            {list.map((p) =>
              p.kind === 'folder' ? (
                <FolderPack
                  key={p.path}
                  cfg={cfg}
                  pack={p}
                  kept={kept}
                  versions={versions}
                  busy={busy}
                  setBusy={setBusy}
                  keepPack={keepPack}
                  onKeptVersions={async (files) => {
                    await markKeptVersions(cfg, files);
                    setVersions(await loadKeptVersions());
                  }}
                  onOpen={onOpen}
                  onOpenDoc={onOpenDoc}
                  onStudy={onStudy}
                  onQuizzesChanged={onQuizzesChanged}
                  onMessage={onMessage}
                  filter={filter}
                />
              ) : filter === 'all' ? (
                <ZipPack key={p.path} pack={p} got={done[p.path]} busy={busy} onGet={() => void getZip(p)} />
              ) : null,
            )}
          </div>
        ))}
    </section>
  );
}

function ZipPack({ pack, got, busy, onGet }: { pack: RemotePack; got?: string; busy: Busy | null; onGet: () => void }) {
  const b = busy?.key === pack.path ? busy : null;
  return (
    <ul className="list">
      <li className="row">
        <div className="row-main">
          <span className="row-title">
            <Icon name="cloud" size={16} /> {pack.name.replace(/\.zip$/i, '')}
          </span>
          <span className="row-sub muted small">
            ZIP pack · {formatBytes(pack.size)}
            {pack.parts.length > 1 ? ` · ${pack.parts.length} parts` : ''}
            {got ? (got === pack.version ? ' · downloaded' : ' · updated since you downloaded it') : ' · download it to see what’s inside'}
          </span>
          {b && (
            <span className="progress">
              <span style={{ width: `${b.p * 100}%` }} />
            </span>
          )}
        </div>
        <button className="btn small-btn" disabled={!!busy} onClick={onGet} title="Download into Kept in app (works offline afterwards)">
          {b ? `${b.label} ${Math.round(b.p * 100)}%` : got === pack.version ? 'Download again' : 'Download'}
        </button>
      </li>
    </ul>
  );
}

interface FolderProps {
  cfg: RemoteConfig;
  pack: RemotePack;
  kept: ImportedItem[];
  versions: Record<string, string>;
  busy: Busy | null;
  setBusy: (b: Busy | null) => void;
  keepPack: Props['keepPack'];
  onKeptVersions: (files: RemoteFile[]) => Promise<void>;
  onOpen: Props['onOpen'];
  onOpenDoc: Props['onOpenDoc'];
  onStudy: Props['onStudy'];
  onQuizzesChanged: Props['onQuizzesChanged'];
  onMessage: Props['onMessage'];
  filter: TypeFilter;
}

/** A folder pack: every file listed by type without downloading; open one online, keep all, update changed files. */
function FolderPack({ cfg, pack, kept, versions, busy, setBusy, keepPack, onKeptVersions, onOpen, onOpenDoc, onStudy, onQuizzesChanged, onMessage, filter }: FolderProps) {
  const named = useMemo(() => remoteNamedFiles(cfg, pack), [cfg, pack]);
  const fileOf = useMemo(() => new Map(named.map((n, i) => [n, pack.files[i]])), [named, pack]);
  const media = useMemo(() => groupFiles(named), [named]);
  const docs = useMemo(() => docsFrom(named), [named]);
  const quizFiles = useMemo(() => named.filter((n) => isQuizName(n.name)), [named]);

  const inPack = kept.filter((k) => sourceOf(k.folder).pack === pack.name);
  const keptMedia = (name: string, folder: string) => inPack.find((k) => !isDocItem(k) && k.folder === folder && sameName(k.name, name));
  const keptDoc = (name: string, folder: string) => inPack.find((k) => isDocItem(k) && k.folder === folder && sameName(k.name, name));
  const folderOf = (f: RemoteFile) => (f.sub ? `${pack.name}/${f.sub}` : pack.name);
  const isKept = inPack.length > 0;

  /** Files that are new or changed since they were kept (only once something of the pack is kept). */
  const changed = isKept
    ? pack.files.filter((f) => {
        const v = versions[`${cfg.repo}|${f.path}`];
        if (v) return v !== f.version;
        // kept before versions were recorded: compare what we can
        const folder = folderOf(f);
        if (isMediaName(f.name)) return keptMedia(f.name, folder)?.size !== f.size;
        if (isPackDoc({ name: f.name, folder })) return keptDoc(f.name, folder)?.size !== f.size;
        return false;
      })
    : [];
  const b = busy?.key === pack.path ? busy : null;

  /** Download (with progress on this pack), then do something with the file. */
  async function fetchOne(n: NamedFile, label: string): Promise<File> {
    const f = fileOf.get(n)!;
    setBusy({ key: pack.path, label, p: 0 });
    try {
      return await fetchRemoteFile(cfg, f, (p) => setBusy({ key: pack.path, label, p }));
    } finally {
      setBusy(null);
    }
  }

  async function openMedia(m: MediaItem) {
    const k = keptMedia(m.name, m.folder);
    if (k) return onOpen(importedToMedia(k));
    const n = named.find((x) => x.get === m.getFile)!;
    try {
      await fetchOne(n, `Opening ${m.ext.toUpperCase()}`);
      onOpen(m);
    } catch (e) {
      onMessage(`Couldn’t open “${m.name}”: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function openDoc(d: NamedFile) {
    const k = keptDoc(d.name, d.folder);
    if (k) return onOpenDoc(importedToDoc(k));
    try {
      await fetchOne(d, 'Opening');
      onOpenDoc(d);
    } catch (e) {
      onMessage(`Couldn’t open “${d.name}”: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function openQuiz(q: NamedFile) {
    try {
      const res = await cacheQuiz(await (await fetchOne(q, 'Opening')).text());
      await onQuizzesChanged();
      const m = media.find((x) => x.kind === 'video' && x.getQuizJson === q.get) ?? media.find((x) => x.getQuizJson === q.get);
      const k = m && keptMedia(m.name, m.folder);
      onStudy(res.quiz, res.warnings, k ? importedToMedia(k) : m);
    } catch (e) {
      onMessage(`Couldn’t open the quiz: ${e instanceof Error ? e.message : e}`);
    }
  }

  /** Download the given files (progress by bytes) so the copies below read them from the session cache. */
  async function prefetch(files: NamedFile[], label: string) {
    const total = files.reduce((s, f) => s + f.size, 0) || 1;
    let doneBytes = 0;
    for (const n of files) {
      const f = fileOf.get(n)!;
      await fetchRemoteFile(cfg, f, (p) => setBusy({ key: pack.path, label, p: (doneBytes + p * f.size) / total }));
      doneBytes += f.size;
    }
  }

  /** The pack as one zip file, saved to the device (Files / Downloads), not into the app. */
  async function saveZip() {
    if (!pack.zip) return;
    setBusy({ key: pack.path, label: 'Downloading zip', p: 0 });
    try {
      const file = await downloadPack(cfg, { ...pack, kind: 'zip', name: pack.zip.name, size: pack.zip.size, parts: pack.zip.parts }, (p) =>
        setBusy({ key: pack.path, label: 'Downloading zip', p }),
      );
      const r = await saveFile(file);
      if (r === 'downloaded') onMessage(`“${file.name}” downloaded.`);
      else if (r === 'saved') onMessage(`Saved “${file.name}”.`);
    } catch (e) {
      onMessage(`Couldn’t download the zip: ${e instanceof Error ? e.message : e}`);
    } finally {
      await clearRemoteTemp();
      setBusy(null);
    }
  }

  async function keepAll() {
    setBusy({ key: pack.path, label: 'Downloading', p: 0 });
    try {
      await prefetch(named, 'Downloading');
      for (const q of quizFiles) await cacheQuiz(await (await q.get()).text()).catch(() => undefined);
      setBusy({ key: pack.path, label: 'Saving', p: 0 });
      await keepPack(media, docs, (p) => setBusy({ key: pack.path, label: 'Saving', p }));
      await onKeptVersions(pack.files);
      await onQuizzesChanged();
      onMessage(`“${pack.name}” is kept in the app (works offline).`);
    } catch (e) {
      onMessage(`Couldn’t keep “${pack.name}”: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }

  /** Only the new / changed files: media and documents replaced, sidecars swapped inside the kept media. */
  async function update() {
    const files = named.filter((n) => changed.includes(fileOf.get(n)!));
    setBusy({ key: pack.path, label: 'Downloading', p: 0 });
    try {
      await prefetch(files, 'Downloading');
      setBusy({ key: pack.path, label: 'Updating', p: 0.5 });
      const pdfOf = matchPdfs(named);
      const newMedia: MediaItem[] = [];
      const newDocs: NamedFile[] = [];
      for (const n of files) {
        if (isMediaName(n.name)) {
          const old = keptMedia(n.name, n.folder);
          if (old) await deleteImported(old);
          const m = media.find((x) => x.getFile === n.get);
          if (m) newMedia.push(m);
          continue;
        }
        if (isPackDoc(n)) {
          const old = keptDoc(n.name, n.folder);
          if (old) await deleteImported(old);
          newDocs.push(n);
        }
        if (isQuizName(n.name)) await cacheQuiz(await (await n.get()).text()).catch(() => undefined);
        // sidecar of kept media files (not being replaced themselves): swap it in place
        const role = roleOf(n.name);
        if (!role) continue;
        for (const m of media) {
          const k = keptMedia(m.name, m.folder);
          if (!k || files.some((x) => x.get === m.getFile)) continue;
          const belongs =
            role === 'pdf'
              ? [...pdfOf.entries()].some(([mf, pdf]) => pdf === n && mf.get === m.getFile)
              : role === 'quiz'
                ? m.getQuizJson === n.get
                : role === 'chapters'
                  ? m.getChaptersVtt === n.get
                  : m.getCaptionsVtt === n.get;
          if (belongs) await replaceSidecars(k, [{ role, file: await n.get() }]);
        }
      }
      if (newMedia.length || newDocs.length) await keepPack(newMedia, newDocs, (p) => setBusy({ key: pack.path, label: 'Updating', p: 0.5 + p / 2 }));
      await onKeptVersions(pack.files);
      await onQuizzesChanged();
      onMessage(`“${pack.name}” updated: ${files.map((f) => f.name).join(', ')}.`);
    } catch (e) {
      onMessage(`Couldn’t update “${pack.name}”: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }

  const status = (n: NamedFile, keptItem: ImportedItem | undefined) => {
    const f = fileOf.get(n)!;
    if (changed.includes(f)) return keptItem ? 'update available' : 'new';
    if (keptItem) return 'kept';
    return isFetched(f) ? 'downloaded for now' : 'online';
  };

  const durations = useDurations(media.map((m) => ({ name: m.name, size: m.size, kind: m.kind === 'video' ? 'video' : 'audio' })));
  const totals = totalsLine(durations, media);
  const rows: PackRow[] = [
    ...media.map((m): PackRow => {
      const n = named.find((x) => x.get === m.getFile)!;
      return {
        key: `m:${m.name}`,
        type: m.kind,
        source: isSourceFolder(m.folder),
        title: displayTitle(m.name),
        detail: [`${m.ext.toUpperCase()} · ${formatBytes(m.size)}`, fmtDuration(durationOf(durations, m.name, m.size)), sidecarList(m), status(n, keptMedia(m.name, m.folder))].filter(Boolean).join(' · '),
        onOpen: busy ? undefined : () => void openMedia(m),
      };
    }),
    ...docs.map((d): PackRow => {
      const pdf = isPdfName(d.name);
      if (isSourceFolder(d.folder)) {
        const marked = pdf && /\b(marked|marcad[oa]s?)\b/i.test(d.name);
        return {
          key: `s:${d.folder}/${d.name}`,
          type: 'source',
          title: displayTitle(d.name),
          detail: `${marked ? 'All the source material in one PDF, marked where the script uses it' : kindLabel(d.name)} · ${formatBytes(d.size)} · ${status(d, keptDoc(d.name, d.folder))}`,
          onOpen: busy ? undefined : () => void openDoc(d),
          source: true,
          first: marked,
        };
      }
      return {
        key: `d:${d.name}`,
        type: pdf ? 'pdf' : 'practice',
        title: displayTitle(d.name),
        detail: `${pdf ? 'PDF' : 'Practice page (HTML)'} · ${formatBytes(d.size)} · ${status(d, keptDoc(d.name, d.folder))}`,
        onOpen: busy ? undefined : () => void openDoc(d),
      };
    }),
    ...quizFiles.map(
      (q): PackRow => ({
        key: `q:${q.name}`,
        type: 'quiz',
        title: displayTitle(baseOf(q.name)),
        detail: `Quiz · ${formatBytes(q.size)}${changed.includes(fileOf.get(q)!) ? ' · update available' : ''}`,
        onOpen: busy ? undefined : () => void openQuiz(q),
      }),
    ),
  ];

  const keptAll = isKept && media.every((m) => keptMedia(m.name, m.folder)) && docs.every((d) => keptDoc(d.name, d.folder));
  return (
    <PackView
      title={pack.name}
      icon="cloud"
      sub={`${pack.files.length} files · ${formatBytes(pack.size)}${totals ? ` · ${totals}` : ''} · ${
        changed.length ? `${changed.length} update${changed.length === 1 ? '' : 's'}` : keptAll ? 'kept in app' : isKept ? 'partly kept' : 'online: tap a file to open it without keeping'
      }${b ? ` · ${b.label} ${Math.round(b.p * 100)}%` : ''}`}
      rows={rows}
      filter={filter}
      progress={b ? b.p : null}
      open={(!isKept || changed.length > 0) && filter === 'all'}
      actions={
        <>
          {changed.length > 0 && (
            <button className="btn small-btn primary" disabled={!!busy} onClick={() => void update()} title={`Download only: ${changed.map((f) => f.name).join(', ')}`}>
              Update ({changed.length})
            </button>
          )}
          {pack.zip && (
            <button
              className="icon-btn"
              disabled={!!busy}
              onClick={() => void saveZip()}
              aria-label={`Download ${pack.zip.name}`}
              title={`Download the whole pack as one zip to this device (${formatBytes(pack.zip.size)})`}
            >
              <Icon name="download" />
            </button>
          )}
          {!keptAll && !changed.length && (
            <button className="btn small-btn" disabled={!!busy} onClick={() => void keepAll()} title="Download everything into Kept in app (works offline afterwards)">
              Keep in app
            </button>
          )}
        </>
      }
    />
  );
}
