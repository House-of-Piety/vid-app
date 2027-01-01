import { durationOf, fmtDuration, totalsLine, useDurations } from '../lib/durations';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  baseOf,
  docsFrom,
  formatBytes,
  groupFiles,
  isMediaName,
  isPackDoc,
  isPdfName,
  isQuizName,
  isSourceFolder,
  kindLabel,
  matchPdfs,
  sourceOf,
  type MediaItem,
  type NamedFile,
} from '../lib/media';
import { normalizeName } from '../lib/resume';
import { displayTitle } from '../lib/cover';
import { deleteImported, importedToDoc, importedToMedia, isDocItem, replaceSidecars, type ImportedItem, type Role } from '../lib/importStore';
import {
  clearRemoteTemp,
  downloadPack,
  fetchRemoteFile,
  isFetched,
  listPacks,
  loadDownloaded,
  loadKeptVersions,
  loadPackDates,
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
import { sortPacks, type PackSort } from '../lib/packSort';
import { spent } from '../lib/packTime';
import { cancelJob, enqueueJob, isCancelled, jobOf, jobsBusy, useJobs, type JobsState } from '../lib/jobs';
import type { Quiz } from '../lib/quiz/types';
import { Icon } from './Icons';
import type { Playlist } from '../lib/playlist';
import { PackView, PlayAllButton, sidecarList, type PackRow, type TypeFilter } from './PackView';

interface Props {
  visible: boolean;
  /** Unpack a downloaded zip into "Kept in app". `onProgress` gets 0–1. Returns how many files were kept. */
  keepZip: (zip: File, onProgress: (p: number) => void, signal?: AbortSignal) => Promise<number>;
  /** Keep media + documents (already kept ones skipped). */
  keepPack: (media: MediaItem[], docs: NamedFile[], onProgress: (p: number) => void) => Promise<number>;
  kept: ImportedItem[];
  onOpen: (item: MediaItem) => void;
  onPlayAll: (playlist: Playlist, from: MediaItem) => void;
  onOpenDoc: (doc: NamedFile) => void;
  onStudy: (quiz: Quiz, warnings: string[], item?: MediaItem) => void;
  onQuizzesChanged: () => Promise<void>;
  onMessage: (m: string) => void;
  /** Home's type filter. */
  filter?: TypeFilter;
  /** Search: only packs whose name or files contain all these words. */
  query?: string;
  /** Home's order, and the time spent per pack (by name) it may use. */
  sort?: PackSort;
  packTimes?: Record<string, number>;
  /** Only packs with something saved in the app. */
  onlySaved?: boolean;
  /** Hide the section heading (Home's Online tab has its own). */
  bare?: boolean;
}

/** Every word of the query appears in the text (accents and case ignored). */
export function matchesQuery(text: string, query: string): boolean {
  const norm = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const t = norm(text);
  return norm(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w));
}

const NO_TIMES: Record<string, number> = {};
/** The name a pack has once saved in the app. */
const keptName = (p: RemotePack) => (p.kind === 'zip' ? p.name.replace(/\.zip$/i, '') : p.name);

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
export function OnlinePacks({
  visible,
  keepZip,
  keepPack,
  kept,
  onOpen,
  onPlayAll,
  onOpenDoc,
  onStudy,
  onQuizzesChanged,
  onMessage,
  filter = 'all',
  query = '',
  sort = 'az',
  packTimes = NO_TIMES,
  onlySaved = false,
  bare,
}: Props) {
  const [cfg, setCfg] = useState<RemoteConfig | null | undefined>(undefined);
  const [form, setForm] = useState<{ repo: string; token: string } | null>(null);
  const [packs, setPacks] = useState<RemotePack[] | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const jobs = useJobs();
  const anyJob = jobsBusy();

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
    if (!validRepo(c.repo)) return setError('Escribe el repo como propietario/nombre, p. ej. House-of-Piety/Remote.');
    if (!c.token) return setError('Pega el token.');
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
    if (!confirm('¿Desconectar el repo y borrar el token de este dispositivo? Los packs que guardaste siguen en Guardado en la app.')) return;
    await saveRemoteConfig(null);
    setCfg(null);
    setPacks(null);
    setError(null);
  }

  /** Old-style zip pack: download the whole zip into Kept in app. */
  function getZip(pack: RemotePack) {
    if (!cfg) return;
    enqueueJob(pack.path, 'Descargando', async (progress, signal) => {
      try {
        const zip = await downloadPack(cfg, pack, (p) => progress('Descargando', p), signal);
        signal.throwIfAborted();
        progress('Guardando', 0);
        const n = await keepZip(zip, (p) => progress('Guardando', p), signal);
        await markDownloaded(pack);
        setDone(await loadDownloaded());
        onMessage(`«${pack.name}» descargado: ${n === 1 ? '1 archivo' : `${n} archivos`} ya en Guardado en la app (funciona sin conexión).`);
      } catch (e) {
        if (isCancelled(e, signal)) onMessage(`Descarga de «${pack.name}» cancelada.`);
        else onMessage(`No se pudo descargar «${pack.name}»: ${e instanceof Error ? e.message : e}`);
      } finally {
        await clearRemoteTemp();
      }
    });
  }

  // «Añadidos recientemente»: the dates are asked for the first time they are needed (until then, A–Z).
  const [dates, setDates] = useState<Record<string, number> | null>(null);
  const [datesFailed, setDatesFailed] = useState(false);
  const needDates = sort === 'recent' && visible;
  useEffect(() => {
    if (!needDates || !cfg || !packs) return;
    let cancelled = false;
    setDatesFailed(false);
    loadPackDates(cfg, packs)
      .then((d) => !cancelled && setDates(d))
      .catch(() => !cancelled && setDatesFailed(true));
    return () => {
      cancelled = true;
    };
  }, [needDates, cfg, packs]);

  const keptNames = useMemo(() => new Set(kept.map((k) => sourceOf(k.folder).pack)), [kept]);
  const shown = useMemo(() => {
    const q = query.trim();
    const list = (packs ?? []).filter(
      (p) =>
        (!onlySaved || keptNames.has(keptName(p))) &&
        (!q || matchesQuery([p.name, p.folder, ...(p.files ?? []).map((f) => f.name)].join(' '), q)),
    );
    return sortPacks(list, sort === 'recent' && !dates ? 'az' : sort, (p) => ({
      title: `${p.folder}/${p.name}`,
      added: dates?.[p.path] ?? 0,
      time: packTimes[keptName(p)] ?? 0,
    }));
  }, [packs, query, onlySaved, keptNames, sort, dates, packTimes]);
  const byTime = sort === 'most' || sort === 'least';
  const timeNote = (p: RemotePack) => (byTime ? `${spent(packTimes[keptName(p)] ?? 0)} dedicados` : '');

  if (cfg === undefined) return null;

  return (
    <section>
      <h2 className={bare ? 'bare-h2' : ''}>
        {!bare && 'Packs en línea'}
        {cfg && (
          <>
            <button className="linkish small" onClick={() => void refresh()} disabled={loading || anyJob}>
              {loading ? 'Cargando…' : 'Actualizar'}
            </button>
            <button className="linkish small" onClick={() => void disconnect()} disabled={anyJob}>
              Desconectar
            </button>
          </>
        )}
      </h2>

      {!cfg && !form && (
        <p className="muted small">
          Explora y descarga packs de estudio de tu repo privado de GitHub.{' '}
          <button className="linkish small" onClick={() => setForm({ repo: 'House-of-Piety/Remote', token: '' })}>
            Conectar un repo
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
            <span className="small muted">Repo (propietario/nombre)</span>
            <input value={form.repo} onChange={(e) => setForm({ ...form, repo: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </label>
          <label>
            <span className="small muted">Token de acceso (fine-grained, Contents: Read-only, solo este repo)</span>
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
          <p className="muted small">El token se guarda solo en este dispositivo y solo se envía a api.github.com. La app nunca sube nada.</p>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? 'Comprobando…' : 'Conectar'}
            </button>
            <button className="btn" type="button" onClick={() => (setForm(null), setError(null))}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {error && <p className="remote-error small">{error}</p>}

      {cfg && packs && packs.length === 0 && <p className="muted small">Todavía no hay packs en {cfg.repo}.</p>}
      {cfg && packs && packs.length > 0 && shown.length === 0 && query.trim() && (
        <p className="muted small">Ningún pack en línea coincide con «{query.trim()}».</p>
      )}
      {cfg && packs && packs.length > 0 && onlySaved && shown.length === 0 && (
        <p className="muted small">No tienes guardado en la app ningún pack de este repo.</p>
      )}
      {cfg && packs && sort === 'recent' && !dates && (
        <p className="muted small" role="status">
          {datesFailed ? 'No se pudieron consultar las fechas de los packs: se muestran de la A a la Z.' : 'Consultando las fechas de los packs…'}
        </p>
      )}
      {cfg && !packs && !loading && !error && <p className="muted small">Conectado a {cfg.repo}. Toca Actualizar para ver los packs.</p>}

      {cfg &&
        shown.flatMap((p, i): ReactNode[] => {
          // A heading each time the folder changes, so any order still says which subject a pack is from.
          const head = (i ? p.folder !== shown[i - 1].folder : p.folder !== '') && (
            <h3 key={`h:${p.path}`} className="pack-group-title">
              <Icon name="cloud" size={16} /> {p.folder || 'Otros packs'}
            </h3>
          );
          return [
            head,
            p.kind === 'folder' ? (
              <FolderPack
                key={p.path}
                cfg={cfg}
                pack={p}
                kept={kept}
                versions={versions}
                jobs={jobs}
                keepPack={keepPack}
                onKeptVersions={async (files) => {
                  await markKeptVersions(cfg, files);
                  setVersions(await loadKeptVersions());
                }}
                onOpen={onOpen}
                onPlayAll={onPlayAll}
                onOpenDoc={onOpenDoc}
                onStudy={onStudy}
                onQuizzesChanged={onQuizzesChanged}
                onMessage={onMessage}
                filter={filter}
                note={timeNote(p)}
              />
            ) : filter === 'all' ? (
              <ZipPack key={p.path} pack={p} got={done[p.path]} jobs={jobs} onGet={() => getZip(p)} note={timeNote(p)} />
            ) : null,
          ];
        })}
    </section>
  );
}

function ZipPack({ pack, got, jobs, onGet, note }: { pack: RemotePack; got?: string; jobs: JobsState; onGet: () => void; note?: string }) {
  const job = jobOf(jobs, pack.path);
  const b = job.running;
  return (
    <ul className="list">
      <li className="row">
        <div className="row-main">
          <span className="row-title">
            <Icon name="cloud" size={16} /> {pack.name.replace(/\.zip$/i, '')}
          </span>
          <span className="row-sub muted small">
            Pack ZIP · {formatBytes(pack.size)}
            {pack.parts.length > 1 ? ` · ${pack.parts.length} partes` : ''}
            {got ? (got === pack.version ? ' · descargado' : ' · actualizado desde que lo descargaste') : ' · descárgalo para ver qué contiene'}
            {note ? ` · ${note}` : ''}
          </span>
          {b && (
            <span className="progress">
              <span style={{ width: `${b.p * 100}%` }} />
            </span>
          )}
        </div>
        {job.queuedAt > 0 ? (
          <QueuedButton n={job.queuedAt} onCancel={() => cancelJob(pack.path)} />
        ) : (
          <button className="btn small-btn" disabled={!!b} onClick={onGet} title="Descargar en Guardado en la app (luego funciona sin conexión)">
            {b ? `${b.label} ${Math.round(b.p * 100)}%` : got === pack.version ? 'Descargar de nuevo' : 'Descargar'}
          </button>
        )}
        {b && <CancelButton cancelling={b.cancelling} onCancel={() => cancelJob(pack.path)} />}
      </li>
    </ul>
  );
}

interface FolderProps {
  cfg: RemoteConfig;
  pack: RemotePack;
  kept: ImportedItem[];
  versions: Record<string, string>;
  jobs: JobsState;
  keepPack: Props['keepPack'];
  onKeptVersions: (files: RemoteFile[]) => Promise<void>;
  onOpen: Props['onOpen'];
  onPlayAll: Props['onPlayAll'];
  onOpenDoc: Props['onOpenDoc'];
  onStudy: Props['onStudy'];
  onQuizzesChanged: Props['onQuizzesChanged'];
  onMessage: Props['onMessage'];
  filter: TypeFilter;
  /** Extra text for the second line (time spent). */
  note?: string;
}

/** A folder pack: every file listed by type without downloading; open one online, keep all, update changed files. */
function FolderPack({
  cfg,
  pack,
  kept,
  versions,
  jobs,
  keepPack,
  onKeptVersions,
  onOpen,
  onPlayAll,
  onOpenDoc,
  onStudy,
  onQuizzesChanged,
  onMessage,
  filter,
  note,
}: FolderProps) {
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
  /** Chapters, subtitles, quiz and read-along PDF that travel with a media file. */
  const sidecarsOf = (m: MediaItem) => named.filter((n) => [m.getChaptersVtt, m.getCaptionsVtt, m.getQuizJson, m.getPdf].includes(n.get));
  const namedOf = useMemo(() => new Map(named.map((n, i) => [pack.files[i], n])), [named, pack]);

  /**
   * Files kept in the app (or opened as a test) that changed online since, plus new chapters/subtitles/quiz/PDF
   * of a kept video. Files never kept are not updates: «Guardar lo que falta» or their own «Guardar» get them.
   */
  const changed = pack.files.filter((f) => {
    const v = versions[`${cfg.repo}|${f.path}`];
    if (v) return v !== f.version;
    // kept before versions were recorded (or from a zip): compare what we can
    const folder = folderOf(f);
    if (isMediaName(f.name)) {
      const k = keptMedia(f.name, folder);
      return !!k && k.size !== f.size;
    }
    if (isPackDoc({ name: f.name, folder })) {
      const k = keptDoc(f.name, folder);
      return !!k && k.size !== f.size;
    }
    const n = namedOf.get(f)!;
    const owner = media.find((m) => sidecarsOf(m).includes(n));
    const k = owner && keptMedia(owner.name, owner.folder);
    if (!k) return false;
    const role = roleOf(f.name);
    const had = k.files.find((x) => x.role === role);
    return !had || had.size !== f.size;
  });
  /** A file being opened online (not queued: it is one file, wanted now). */
  const [opening, setOpening] = useState<Busy | null>(null);
  const job = jobOf(jobs, pack.path);
  const b = opening ?? job.running;
  const busy = opening !== null;
  /** This pack's buttons wait while one of its own jobs runs or a file of it is being opened. */
  const locked = busy || job.running !== null;

  /** Download (with progress on this pack), then do something with the file. */
  async function fetchOne(n: NamedFile, label: string): Promise<File> {
    const f = fileOf.get(n)!;
    setOpening({ key: pack.path, label, p: 0 });
    try {
      return await fetchRemoteFile(cfg, f, (p) => setOpening({ key: pack.path, label, p }));
    } finally {
      setOpening(null);
    }
  }

  async function openMedia(m: MediaItem) {
    const k = keptMedia(m.name, m.folder);
    if (k) return onOpen(importedToMedia(k));
    const n = named.find((x) => x.get === m.getFile)!;
    try {
      await fetchOne(n, `Abriendo ${m.ext.toUpperCase()}`);
      onOpen(m);
    } catch (e) {
      onMessage(`No se pudo abrir «${m.name}»: ${e instanceof Error ? e.message : e}`);
    }
  }

  /** Play all: kept videos from the app; the others are downloaded one at a time, the next one while one plays. */
  async function playAll(p: Playlist, from: MediaItem) {
    const best = (m: MediaItem) => {
      const k = keptMedia(m.name, m.folder);
      return k ? importedToMedia(k) : m;
    };
    const items = p.items.map(best);
    const first = items[p.items.indexOf(from)];
    try {
      if (first === from) await fetchOne(named.find((x) => x.get === from.getFile)!, `Abriendo ${from.ext.toUpperCase()}`);
      onPlayAll({ ...p, items, online: true }, first);
    } catch (e) {
      onMessage(`No se pudo abrir «${from.name}»: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function openDoc(d: NamedFile) {
    const k = keptDoc(d.name, d.folder);
    if (k) return onOpenDoc(importedToDoc(k));
    try {
      await fetchOne(d, 'Abriendo');
      onOpenDoc(d);
    } catch (e) {
      onMessage(`No se pudo abrir «${d.name}»: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function openQuiz(q: NamedFile) {
    try {
      const res = await cacheQuiz(await (await fetchOne(q, 'Abriendo')).text());
      await onKeptVersions([fileOf.get(q)!]);
      await onQuizzesChanged();
      const m = media.find((x) => x.kind === 'video' && x.getQuizJson === q.get) ?? media.find((x) => x.getQuizJson === q.get);
      const k = m && keptMedia(m.name, m.folder);
      onStudy(res.quiz, res.warnings, k ? importedToMedia(k) : m);
    } catch (e) {
      onMessage(`No se pudo abrir el test: ${e instanceof Error ? e.message : e}`);
    }
  }

  /** Download the given files (progress by bytes) so the copies below read them from the session cache. */
  async function prefetch(files: NamedFile[], label: string, progress: (label: string, p: number) => void, signal: AbortSignal) {
    const total = files.reduce((s, f) => s + f.size, 0) || 1;
    let doneBytes = 0;
    for (const n of files) {
      signal.throwIfAborted();
      const f = fileOf.get(n)!;
      await fetchRemoteFile(cfg, f, (p) => progress(label, (doneBytes + p * f.size) / total));
      doneBytes += f.size;
    }
  }

  /** The pack as one zip file, saved to the device (Files / Downloads), not into the app. */
  function saveZip() {
    const zip = pack.zip;
    if (!zip) return;
    enqueueJob(pack.path, 'Descargando el zip', async (progress, signal) => {
      try {
        const file = await downloadPack(
          cfg,
          {
            ...pack,
            kind: 'zip',
            name: zip.name,
            size: zip.size,
            parts: zip.parts,
          },
          (p) => progress('Descargando el zip', p),
          signal,
        );
        signal.throwIfAborted();
        const r = await saveFile(file);
        if (r === 'downloaded') onMessage(`«${file.name}» descargado.`);
        else if (r === 'saved') onMessage(`«${file.name}» guardado.`);
      } catch (e) {
        if (isCancelled(e, signal)) onMessage(`Descarga del zip cancelada.`);
        else onMessage(`No se pudo descargar el zip: ${e instanceof Error ? e.message : e}`);
      } finally {
        await clearRemoteTemp();
      }
    });
  }

  function keepAll() {
    enqueueJob(pack.path, 'Descargando', async (progress, signal) => {
      try {
        await prefetch(named, 'Descargando', progress, signal);
        signal.throwIfAborted();
        for (const q of quizFiles) await cacheQuiz(await (await q.get()).text()).catch(() => undefined);
        progress('Guardando', 0);
        await keepPack(media, docs, (p) => progress('Guardando', p));
        await onKeptVersions(pack.files);
        await onQuizzesChanged();
        onMessage(`«${pack.name}» guardado en la app (funciona sin conexión).`);
      } catch (e) {
        if (isCancelled(e, signal)) onMessage(`Guardado de «${pack.name}» cancelado.`);
        else onMessage(`No se pudo guardar «${pack.name}»: ${e instanceof Error ? e.message : e}`);
      }
    });
  }

  /** One file into Kept in app: a video or audio with its chapters, subtitles, quiz and PDF; a document; or a test. */
  function keepOne(n: NamedFile) {
    const m = media.find((x) => x.getFile === n.get);
    const files = m ? [n, ...sidecarsOf(m)] : [n];
    enqueueJob(oneKey(n), 'Descargando', async (progress, signal) => {
      try {
        await prefetch(files, 'Descargando', progress, signal);
        signal.throwIfAborted();
        for (const q of files.filter((x) => isQuizName(x.name))) await cacheQuiz(await (await q.get()).text()).catch(() => undefined);
        progress('Guardando', 0);
        if (m) await keepPack([m], [], (p) => progress('Guardando', p));
        else if (!isQuizName(n.name)) await keepPack([], [n], (p) => progress('Guardando', p));
        await onKeptVersions(files.map((x) => fileOf.get(x)!));
        await onQuizzesChanged();
        onMessage(`«${n.name}» guardado en la app (funciona sin conexión).`);
      } catch (e) {
        if (isCancelled(e, signal)) onMessage(`Guardado de «${n.name}» cancelado.`);
        else onMessage(`No se pudo guardar «${n.name}»: ${e instanceof Error ? e.message : e}`);
      }
    });
  }
  const oneKey = (n: NamedFile) => `${pack.path}|${n.folder}/${n.name}`;

  /** «Guardar» on one row (or its queue / cancel button while it runs). */
  function keepButton(n: NamedFile, keptAlready: boolean) {
    const j = jobOf(jobs, oneKey(n));
    if (j.queuedAt > 0) return <QueuedButton n={j.queuedAt} onCancel={() => cancelJob(oneKey(n))} />;
    if (j.running) return <CancelButton cancelling={j.running.cancelling} onCancel={() => cancelJob(oneKey(n))} />;
    if (keptAlready || job.running || job.queuedAt) return undefined;
    return (
      <button
        className="btn small-btn"
        onClick={() => keepOne(n)}
        disabled={busy}
        aria-label={`Guardar ${n.name} en la app`}
        title="Guardar solo este archivo en la app (luego funciona sin conexión)"
      >
        <Icon name="download" size={14} /> Guardar
      </button>
    );
  }
  const rowProgress = (n: NamedFile) => jobOf(jobs, oneKey(n)).running?.p ?? null;

  /** Only the new / changed files: media and documents replaced, sidecars swapped inside the kept media. */
  function update() {
    const files = named.filter((n) => changed.includes(fileOf.get(n)!));
    enqueueJob(pack.path, 'Descargando', async (progress, signal) => {
      try {
        await prefetch(files, 'Descargando', progress, signal);
        signal.throwIfAborted();
        progress('Actualizando', 0.5);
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
        if (newMedia.length || newDocs.length) await keepPack(newMedia, newDocs, (p) => progress('Actualizando', 0.5 + p / 2));
        await onKeptVersions(files.map((n) => fileOf.get(n)!));
        await onQuizzesChanged();
        onMessage(`«${pack.name}» actualizado: ${files.map((f) => f.name).join(', ')}.`);
      } catch (e) {
        if (isCancelled(e, signal)) onMessage(`Actualización de «${pack.name}» cancelada.`);
        else onMessage(`No se pudo actualizar «${pack.name}»: ${e instanceof Error ? e.message : e}`);
      }
    });
  }

  const status = (n: NamedFile, keptItem: ImportedItem | undefined) => {
    const f = fileOf.get(n)!;
    if (changed.includes(f)) return keptItem ? 'actualización disponible' : 'nuevo';
    if (keptItem) return 'guardado';
    return isFetched(f) ? 'descargado por ahora' : 'en línea';
  };

  const durations = useDurations(
    media.map((m) => ({
      name: m.name,
      size: m.size,
      kind: m.kind === 'video' ? 'video' : 'audio',
    })),
  );
  const totals = totalsLine(durations, media);
  const rows: PackRow[] = [
    ...media.map((m): PackRow => {
      const n = named.find((x) => x.get === m.getFile)!;
      return {
        key: `m:${m.name}`,
        type: m.kind,
        source: isSourceFolder(m.folder),
        title: displayTitle(m.name),
        detail: [
          `${m.ext.toUpperCase()} · ${formatBytes(m.size)}`,
          fmtDuration(durationOf(durations, m.name, m.size)),
          sidecarList(m),
          status(n, keptMedia(m.name, m.folder)),
        ]
          .filter(Boolean)
          .join(' · '),
        onOpen: busy ? undefined : () => void openMedia(m),
        actions: keepButton(n, !!keptMedia(m.name, m.folder)),
        progress: rowProgress(n),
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
          detail: `${marked ? 'Todo el material de origen en un PDF, marcado donde lo usa el guion' : kindLabel(d.name)} · ${formatBytes(d.size)} · ${status(d, keptDoc(d.name, d.folder))}`,
          onOpen: busy ? undefined : () => void openDoc(d),
          actions: keepButton(d, !!keptDoc(d.name, d.folder)),
          progress: rowProgress(d),
          source: true,
          first: marked,
        };
      }
      return {
        key: `d:${d.name}`,
        type: pdf ? 'pdf' : 'practice',
        title: displayTitle(d.name),
        detail: `${pdf ? 'PDF' : 'Página de práctica (HTML)'} · ${formatBytes(d.size)} · ${status(d, keptDoc(d.name, d.folder))}`,
        onOpen: busy ? undefined : () => void openDoc(d),
        actions: keepButton(d, !!keptDoc(d.name, d.folder)),
        progress: rowProgress(d),
      };
    }),
    ...quizFiles.map((q): PackRow => ({
      key: `q:${q.name}`,
      type: 'quiz',
      title: displayTitle(baseOf(q.name)),
      detail: `Test · ${formatBytes(q.size)}${
        changed.includes(fileOf.get(q)!) ? ' · actualización disponible' : versions[`${cfg.repo}|${fileOf.get(q)!.path}`] ? ' · en Estudiar' : ''
      }`,
      onOpen: busy ? undefined : () => void openQuiz(q),
      actions: keepButton(q, !!versions[`${cfg.repo}|${fileOf.get(q)!.path}`]),
      progress: rowProgress(q),
    })),
  ];

  const keptAll = isKept && media.every((m) => keptMedia(m.name, m.folder)) && docs.every((d) => keptDoc(d.name, d.folder));
  return (
    <PackView
      title={pack.name}
      icon="cloud"
      sub={`${pack.files.length} archivos · ${formatBytes(pack.size)}${totals ? ` · ${totals}` : ''}${note ? ` · ${note}` : ''} · ${
        changed.length
          ? `${changed.length} actualizaci${changed.length === 1 ? 'ón' : 'ones'}`
          : keptAll
            ? 'guardado en la app'
            : isKept
              ? 'guardado en parte'
              : 'en línea: toca un archivo para abrirlo sin guardarlo'
      }${b ? ` · ${b.label} ${Math.round(b.p * 100)}%` : job.queuedAt ? ` · ${QUEUED_LABEL}` : ''}`}
      rows={rows}
      filter={filter}
      progress={b ? b.p : null}
      open={(!isKept || changed.length > 0) && filter === 'all'}
      actions={
        job.queuedAt > 0 ? (
          <QueuedButton n={job.queuedAt} onCancel={() => cancelJob(pack.path)} />
        ) : job.running ? (
          <CancelButton cancelling={job.running.cancelling} onCancel={() => cancelJob(pack.path)} />
        ) : (
          <>
            <PlayAllButton title={pack.name} media={media} disabled={locked} onPlay={(p, from) => void playAll(p, from)} />
            {changed.length > 0 && (
              <button
                className="btn small-btn primary"
                disabled={locked}
                onClick={() => update()}
                title={`Descargar solo: ${changed.map((f) => f.name).join(', ')}`}
              >
                Actualizar ({changed.length})
              </button>
            )}
            {pack.zip && (
              <button
                className="btn small-btn zip-btn"
                disabled={locked}
                onClick={() => saveZip()}
                aria-label={`Guardar ${pack.zip.name} en este dispositivo`}
                title={`Descargar el pack entero como un zip en este dispositivo (${formatBytes(pack.zip.size)})`}
              >
                <Icon name="download" size={16} /> Guardar como zip
              </button>
            )}
            {!keptAll && !changed.length && (
              <button
                className="btn small-btn"
                disabled={locked}
                onClick={() => keepAll()}
                title="Descargar todo en Guardado en la app (luego funciona sin conexión)"
              >
                {isKept ? 'Guardar lo que falta' : 'Guardar en la app'}
              </button>
            )}
          </>
        )
      }
    />
  );
}

const QUEUED_LABEL = 'en cola: empieza cuando acabe lo anterior';

/** The pack's running job (download, save, update): tap to stop it. */
export function CancelButton({ cancelling, onCancel }: { cancelling: boolean; onCancel: () => void }) {
  return (
    <button
      className="btn small-btn queued-btn"
      onClick={onCancel}
      disabled={cancelling}
      title="Detener la descarga"
      aria-label={cancelling ? 'Cancelando' : 'Cancelar la descarga'}
    >
      {cancelling ? 'Cancelando…' : 'Cancelar'} {!cancelling && <span aria-hidden="true">✕</span>}
    </button>
  );
}

/** A pack waiting in the save queue: its place, tap to take it out. */
export function QueuedButton({ n, onCancel }: { n: number; onCancel: () => void }) {
  return (
    <button
      className="btn small-btn queued-btn"
      onClick={onCancel}
      title="Quitar de la cola"
      aria-label={`En cola, posición ${n}. Toca para quitarlo de la cola`}
    >
      En cola{n > 1 ? ` (${n}º)` : ''} <span aria-hidden="true">✕</span>
    </button>
  );
}
