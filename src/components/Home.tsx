import { useEffect, useMemo, useRef, useState } from 'react';
import { FILE_ACCEPT, kindOf, baseOf, docsFrom, formatBytes, groupFiles, isPdfName, isQuizName, isSourceFolder, kindLabel, sourceOf, namedFromFiles, playabilityProblem, type MediaItem, type NamedFile } from '../lib/media';
import { durationOf, fmtDuration, totalsLine, useDurations } from '../lib/durations';
import { cleanStorage, storageReport, type StorageReport } from '../lib/storageReport';
import { isZipName, namedFromZip, saveFile, zipPack } from '../lib/zipMedia';
import { cancelJob, enqueueJob, isCancelled, jobOf, jobsBusy, useJobs } from '../lib/jobs';
import { canPickFolder, folderPermission, forgetFolder, pickFolder, savedFolder, scanFolder } from '../lib/library';
import {
  deleteAllImported,
  deleteImported,
  detectBackend,
  importDoc,
  importItem,
  importedToDoc,
  importedToMedia,
  isDocItem,
  listImported,
  requestPersist,
  type Backend,
  type ImportedItem,
} from '../lib/importStore';
import { deleteResume, listResume } from '../lib/resumeStore';
import type { ResumeState } from '../lib/resume';
import { normalizeName } from '../lib/resume';
import { formatTime } from '../lib/chapterNav';
import { displayTitle } from '../lib/cover';
import { Icon } from './Icons';
import { CancelButton, OnlinePacks, QueuedButton, matchesQuery } from './OnlinePacks';
import { PackView, PlayAllButton, passesFilter, sidecarList, type FileType, type PackRow, type TypeFilter } from './PackView';
import { loadPackTimes, spent } from '../lib/packTime';
import { sortPacks, type PackSort } from '../lib/packSort';
import { cacheQuiz, deleteCachedQuiz, listCachedQuizzes, loadCachedQuiz, type CachedQuiz } from '../lib/quiz/store';
import { parseQuiz } from '../lib/quiz/parse';
import type { Playlist } from '../lib/playlist';
import type { Quiz } from '../lib/quiz/types';

interface Props {
  visible: boolean;
  onOpen: (item: MediaItem) => void;
  /** Play a pack's videos one after another, starting with `from`. */
  onPlayAll: (playlist: Playlist, from: MediaItem) => void;
  /** Open a PDF or practice page on its own. */
  onOpenDoc: (doc: NamedFile) => void;
  onHelp: () => void;
  onVRSettings: () => void;
  onStudy: (quiz: Quiz, warnings: string[], item?: MediaItem) => void;
  /** Files dropped anywhere on the window (handled by App). */
  dropped: File[] | null;
  onDroppedHandled: () => void;
  /** Which bottom tab is showing (Shorts is drawn by App). */
  tab: 'home' | 'search' | 'device';
}

type Sub = 'kept' | 'online';
const SORT_LABEL: Record<PackSort, string> = { az: 'A–Z', recent: 'Añadidos recientemente', most: 'Más tiempo dedicado', least: 'Menos tiempo dedicado' };
const FILTERS: { f: TypeFilter; label: string }[] = [
  { f: 'all', label: 'Todo' },
  { f: 'video', label: 'Vídeos' },
  { f: 'audio', label: 'Audio' },
  { f: 'docs', label: 'Documentos' },
];
/** The row type a kept item is listed as. */
const keptType = (i: ImportedItem): FileType =>
  isDocItem(i) ? (isSourceFolder(i.folder) ? 'source' : isPdfName(i.name) ? 'pdf' : 'practice') : kindOf(i.name) === 'video' ? 'video' : 'audio';
const stored = <T extends string>(key: string, ok: readonly T[], def: T): T => {
  const v = localStorage.getItem(key) as T | null;
  return v && ok.includes(v) ? v : def;
};
const BACKEND_LABEL: Record<Backend, string> = {
  opfs: 'archivos privados de la app (OPFS)',
  'opfs-worker': 'archivos privados de la app (OPFS, worker)',
  idb: 'base de datos de la app (IndexedDB)',
};

const sameFile = (r: Pick<ResumeState, 'name' | 'size'>, m: Pick<MediaItem, 'name' | 'size'>) =>
  normalizeName(r.name) === normalizeName(m.name) && r.size === m.size;

const sameBase = (a: string, b: string) => baseOf(a).toLowerCase() === baseOf(b).toLowerCase();

/** A group shown as one folder: a zip, a folder of the opened library, or the opened loose files. */
interface Pack {
  key: string;
  title: string;
  /** The pack's folder path (its Source subfolder sits inside it). */
  folder: string;
  media: MediaItem[];
  docs: NamedFile[];
}

/** The combined, marked-up source PDF Kokoromake makes ("<name> - Source (marked).pdf"). */
const isMarkedSource = (name: string) => isPdfName(name) && /\b(marked|marcad[oa]s?)\b/i.test(name);

function docRow(d: NamedFile, onOpenDoc: (d: NamedFile) => void, actions?: PackRow['actions']): PackRow {
  const pdf = isPdfName(d.name);
  if (isSourceFolder(d.folder)) {
    const marked = isMarkedSource(d.name);
    return {
      key: `doc:${d.folder}/${d.name}`,
      type: 'source',
      title: displayTitle(d.name),
      detail: marked
        ? `Todo el material de origen en un PDF, marcado donde lo usa el guion · ${formatBytes(d.size)}`
        : `${kindLabel(d.name)} · ${formatBytes(d.size)}`,
      onOpen: () => onOpenDoc(d),
      actions,
      source: true,
      first: marked,
    };
  }
  return {
    key: `doc:${d.folder}/${d.name}`,
    type: pdf ? 'pdf' : 'practice',
    title: displayTitle(d.name),
    detail: `${pdf ? 'PDF · léelo solo o junto al vídeo' : 'Página de práctica (HTML)'} · ${formatBytes(d.size)}`,
    onOpen: () => onOpenDoc(d),
    actions,
  };
}

export function Home({ visible, onOpen, onPlayAll, onOpenDoc, onHelp, onVRSettings, onStudy, dropped, onDroppedHandled, tab }: Props) {
  const [library, setLibrary] = useState<MediaItem[]>([]);
  const [libraryDocs, setLibraryDocs] = useState<NamedFile[]>([]);
  const [picked, setPicked] = useState<MediaItem[]>([]);
  const [pickedDocs, setPickedDocs] = useState<NamedFile[]>([]);
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [resumes, setResumes] = useState<ResumeState[]>([]);
  const [imported, setImported] = useState<ImportedItem[]>([]);
  const [estimate, setEstimate] = useState<StorageReport | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [sub, setSubState] = useState<Sub>(() => stored('homeSub', ['kept', 'online'] as const, 'kept'));
  const [filter, setFilterState] = useState<TypeFilter>(() => stored('homeFilter', ['all', 'video', 'audio', 'docs'] as const, 'all'));
  const [sort, setSortState] = useState<PackSort>(() => stored('homeSort', ['az', 'recent', 'most', 'least'] as const, 'az'));
  /** En línea: only the packs that are (also) saved in the app. Separate from the type filter. */
  const [onlySaved, setOnlySavedState] = useState(() => localStorage.getItem('homeOnlySaved') === '1');
  const setOnlySaved = (v: boolean) => (localStorage.setItem('homeOnlySaved', v ? '1' : '0'), setOnlySavedState(v));
  const [query, setQuery] = useState('');
  const [packTimes, setPackTimes] = useState<Record<string, number>>({});
  const [allContinue, setAllContinue] = useState(false);
  const setSub = (v: Sub) => (localStorage.setItem('homeSub', v), setSubState(v));
  const setFilter = (v: TypeFilter) => (localStorage.setItem('homeFilter', v), setFilterState(v));
  const setSort = (v: PackSort) => (localStorage.setItem('homeSort', v), setSortState(v));
  const [backend, setBackend] = useState<Backend | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<ResumeState | null>(null);
  const [quizzes, setQuizzes] = useState<CachedQuiz[]>([]);
  /** A pack being kept or zipped: its key, what, and progress 0–1. */
  const jobs = useJobs();
  const fileInput = useRef<HTMLInputElement>(null);
  const anyInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    setResumes(await listResume());
    setImported(await listImported());
    setEstimate(await storageReport());
    setPackTimes(await loadPackTimes());
    setQuizzes(await listCachedQuizzes());
  };

  // Refresh the Continue list / storage each time the home screen is shown.
  useEffect(() => {
    if (visible) void refresh();
  }, [visible]);

  useEffect(() => {
    void detectBackend().then(setBackend);
    void (async () => {
      const dir = await savedFolder();
      if (!dir) return;
      setFolder(dir);
      if ((await folderPermission(dir)) === 'granted') await scan(dir);
      else setNeedsPermission(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (dropped?.length) {
      void handlePicked(dropped);
      onDroppedHandled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  async function scan(dir: FileSystemDirectoryHandle) {
    setScanning(true);
    try {
      const found = await scanFolder(dir);
      setLibrary(found.items);
      setLibraryDocs(found.docs);
      setNeedsPermission(false);
    } catch (e) {
      setMessage(`No se pudo leer la carpeta: ${e instanceof Error ? e.message : e}`);
    } finally {
      setScanning(false);
    }
  }

  async function openFolder() {
    try {
      const dir = await pickFolder();
      setFolder(dir);
      await scan(dir);
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') setMessage(String(e));
    }
  }

  async function reopenFolder() {
    if (!folder) return;
    if ((await folderPermission(folder, true)) === 'granted') await scan(folder);
  }

  /** Cache every .quiz.json in a selection, so its Study screen works even without the media. */
  async function cacheQuizzes(files: NamedFile[]): Promise<number> {
    let n = 0;
    for (const f of files.filter((x) => isQuizName(x.name))) {
      try {
        await cacheQuiz(await (await f.get()).text());
        n++;
      } catch (e) {
        setMessage(`«${f.name}»: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (n) setQuizzes(await listCachedQuizzes());
    return n;
  }

  async function handlePicked(list: Iterable<File>) {
    const all = [...list];
    const zips = all.filter((f) => isZipName(f.name));
    const files = namedFromFiles(all.filter((f) => !isZipName(f.name)));
    for (const z of zips) {
      try {
        files.push(...(await namedFromZip(z)));
      } catch (e) {
        setMessage(`«${z.name}»: ${e instanceof Error ? e.message : e}`);
        return;
      }
    }
    const items = groupFiles(files);
    const docs = docsFrom(files);
    void cacheQuizzes(files).then((n) => {
      if (n && !items.length && !docs.length) setMessage(n === 1 ? 'Test añadido. Ábrelo en Estudiar.' : `${n} tests añadidos. Ábrelos en Estudiar.`);
    });
    if (!items.length && !docs.length) {
      if (files.some((f) => isQuizName(f.name))) return;
      setMessage(
        zips.length
          ? 'No hay nada que abrir en el zip (ni audio, ni vídeo, ni PDF, ni página de práctica).'
          : 'No hay nada reproducible en la selección. Elige el archivo de audio o vídeo (junto con sus .vtt / .pdf), o un .zip de estudio.',
      );
      return;
    }
    setPicked((old) => {
      const ids = new Set(items.map((i) => i.id));
      return [...items, ...old.filter((o) => !ids.has(o.id))];
    });
    setPickedDocs((old) => {
      const ids = new Set(docs.map((d) => `${d.folder}/${d.name}`));
      return [...docs, ...old.filter((o) => !ids.has(`${o.folder}/${o.name}`))];
    });
    // "Pick the file again to resume": open the match straight away.
    const match = pending ? items.find((i) => sameFile(pending, i)) : undefined;
    setPending(null);
    if (match) onOpen(match);
    else if (items.length === 1 && !zips.length && !docs.some((d) => !isPdfName(d.name))) onOpen(items[0]);
    else if (!items.length && docs.length === 1) onOpenDoc(docs[0]);
  }

  /** Every media file and document of a pack into app storage (ones already kept are skipped). */
  async function keepPack(media: MediaItem[], docs: NamedFile[], onProgress: (p: number) => void, signal?: AbortSignal): Promise<number> {
    const kept = await listImported();
    const todoMedia = media.filter((it) => !playabilityProblem(it.name) && !kept.some((k) => !isDocItem(k) && sameFile(k, it)));
    const todoDocs = docs.filter((d) => !kept.some((k) => isDocItem(k) && sameFile(k, d) && k.folder === d.folder));
    const total = [...todoMedia, ...todoDocs].reduce((s, i) => s + i.size, 0) || 1;
    let done = 0;
    for (const it of todoMedia) {
      signal?.throwIfAborted();
      await importItem(it, (p) => onProgress((done + p * it.size) / total));
      done += it.size;
    }
    for (const d of todoDocs) {
      signal?.throwIfAborted();
      await importDoc(d, (p) => onProgress((done + p * d.size) / total));
      done += d.size;
    }
    onProgress(1);
    await refresh();
    return media.length + docs.length;
  }

  function keepLibraryPack(pack: Pack) {
    enqueueJob(`keep:${pack.key}`, 'Guardando', async (progress) => {
      try {
        for (const m of pack.media) {
          // the quiz travels with the media; cache it so the Study list knows it
          if (m.getQuizJson) await cacheQuiz(await (await m.getQuizJson()).text()).catch(() => undefined);
        }
        await keepPack(pack.media, pack.docs, (p) => progress('Guardando', p));
        setQuizzes(await listCachedQuizzes());
        setMessage(`«${pack.title}» ya está guardado en la app (funciona sin conexión).`);
      } catch (e) {
        setMessage(`No se pudo guardar «${pack.title}»: ${e instanceof Error ? e.message : e}. Puede que no haya espacio suficiente.`);
        await refresh();
      }
    });
  }

  /** A downloaded study zip → everything in it kept in app as one pack (already kept files skipped), quizzes cached. */
  async function keepZip(zip: File, onProgress: (p: number) => void, signal?: AbortSignal): Promise<number> {
    const files = await namedFromZip(zip);
    signal?.throwIfAborted();
    await cacheQuizzes(files);
    const items = groupFiles(files);
    const docs = docsFrom(files);
    if (!items.length && !docs.length && !files.some((f) => isQuizName(f.name))) throw new Error('nothing to open inside the zip');
    return keepPack(items, docs, onProgress, signal);
  }

  /** «Añadir zip»: study zips from this device straight into Kept in app, one queued job per zip. */
  function addZips(list: FileList) {
    const zips = [...list].filter((f) => isZipName(f.name));
    if (!zips.length) return setMessage('Elige un archivo .zip.');
    for (const z of zips) {
      enqueueJob(`addzip:${z.name}:${z.size}`, `Guardando «${z.name}»`, async (progress, signal) => {
        try {
          const n = await keepZip(z, (p) => progress(`Guardando «${z.name}»`, p), signal);
          setQuizzes(await listCachedQuizzes());
          setMessage(`«${z.name}» guardado en la app: ${n === 1 ? '1 archivo' : `${n} archivos`} (funciona sin conexión).`);
        } catch (e) {
          await refresh();
          if (isCancelled(e, signal)) setMessage(`Guardado de «${z.name}» cancelado.`);
          else setMessage(`No se pudo guardar «${z.name}»: ${e instanceof Error ? e.message : e}`);
        }
      });
    }
  }

  function savePackZip(pack: Pack) {
    enqueueJob(`zip:${pack.key}`, 'Creando el zip', async (progress) => {
      try {
        const file = await zipPack(pack.title, pack.folder, pack.media, pack.docs, (p) => progress('Creando el zip', p));
        const r = await saveFile(file);
        if (r === 'downloaded') setMessage(`«${file.name}» descargado.`);
        else if (r === 'saved') setMessage(`«${file.name}» guardado.`);
      } catch (e) {
        setMessage(`No se pudo crear el zip: ${e instanceof Error ? e.message : e}`);
      }
    });
  }

  async function cleanUp() {
    setCleaning(true);
    try {
      const freed = await cleanStorage();
      await refresh();
      setMessage(freed > 0 ? `Liberados ${formatBytes(freed)}. Los archivos guardados no se han tocado.` : 'No queda nada por limpiar.');
    } finally {
      setCleaning(false);
    }
  }

  async function removeImported(item: ImportedItem) {
    if (!confirm(`¿Borrar «${item.name}» del almacenamiento de la app? Tu posición guardada se conserva.`)) return;
    await deleteImported(item);
    await refresh();
  }

  async function removeAllKept() {
    const size = imported.reduce((s, i) => s + i.files.reduce((t, f) => t + f.size, 0), 0);
    if (!confirm(`¿Borrar todo lo guardado en la app (${imported.length} archivos, ${formatBytes(size)})? No se puede deshacer; los archivos y zips originales no se tocan. Se conservan las posiciones guardadas y el progreso de los tests.`)) return;
    await deleteAllImported();
    await refresh();
    setMessage('Se ha borrado todo lo guardado en la app.');
  }

  async function removeKeptPack(title: string, items: ImportedItem[], packQuizzes: CachedQuiz[]) {
    const size = items.reduce((s, i) => s + i.files.reduce((t, f) => t + f.size, 0), 0);
    if (!confirm(`¿Borrar el pack «${title}» (${items.length} archivo${items.length === 1 ? '' : 's'}, ${formatBytes(size)}) del almacenamiento de la app? Se conservan las posiciones guardadas y el progreso de los tests.`)) return;
    for (const it of items) await deleteImported(it);
    for (const q of packQuizzes) await deleteCachedQuiz(q.id, false);
    await refresh();
    setMessage(`«${title}» borrado del almacenamiento de la app.`);
  }

  const allMedia = useMemo(() => [...picked, ...library], [picked, library]);

  function continueItem(r: ResumeState) {
    const imp = r.importedId ? imported.find((i) => i.id === r.importedId) : undefined;
    if (imp) return onOpen(importedToMedia(imp));
    const impByName = imported.find((i) => sameFile(r, i));
    if (impByName) return onOpen(importedToMedia(impByName));
    const m = allMedia.find((i) => sameFile(r, i));
    if (m) return onOpen(m);
    setPending(r);
    fileInput.current?.click();
  }

  /** Media a cached quiz was made for (picked, scanned or kept in app), if any. */
  function mediaForQuiz(q: CachedQuiz): MediaItem | undefined {
    if (!q.mediaName) return undefined;
    const base = baseOf(q.mediaName).toLowerCase();
    const same = (name: string) => baseOf(name).toLowerCase() === base;
    // only media: a pack's read-along <name>.pdf (or practice page) has the same base name as its video
    const keptMedia = imported.filter((i) => !isDocItem(i) && same(i.name));
    const imp = keptMedia.find((i) => kindOf(i.name) === 'video') ?? keptMedia[0];
    return allMedia.find((m) => same(m.name) && m.kind === 'video') ?? allMedia.find((m) => same(m.name)) ?? (imp && importedToMedia(imp));
  }

  async function openStudy(q: CachedQuiz) {
    const media = mediaForQuiz(q);
    // a fresher copy next to the media wins over the cached text
    if (media?.getQuizJson) {
      try {
        const res = await cacheQuiz(await (await media.getQuizJson()).text());
        if (res.quiz.id === q.id) return onStudy(res.quiz, res.warnings, media);
      } catch {
        /* fall back to the cached copy */
      }
    }
    try {
      const res = parseQuiz(q.text);
      onStudy(res.quiz, res.warnings, media);
    } catch (e) {
      const quiz = await loadCachedQuiz(q.id).catch(() => null);
      if (quiz) onStudy(quiz, [], media);
      else setMessage(`No se pudo abrir el test: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function removeQuiz(q: CachedQuiz) {
    if (!confirm(`¿Quitar el test «${q.title}» y su progreso de la app? El archivo en sí no se toca.`)) return;
    await deleteCachedQuiz(q.id, true);
    setQuizzes(await listCachedQuizzes());
  }

  const isAvailable = (r: ResumeState) =>
    imported.some((i) => i.id === r.importedId || sameFile(r, i)) || allMedia.some((i) => sameFile(r, i));

  /** Library: one pack per zip / folder; loose opened files together. */
  const libPacks = useMemo(() => {
    const m = new Map<string, Pack>();
    const at = (f: string, isPicked: boolean) => {
      const packFolder = sourceOf(f).pack; // a Source subfolder belongs to its pack
      const title = packFolder || (isPicked ? 'Archivos abiertos' : folder?.name ?? 'Archivos');
      let p = m.get(title);
      if (!p) m.set(title, (p = { key: `lib:${title}`, title, folder: packFolder, media: [], docs: [] }));
      return p;
    };
    for (const it of picked) at(it.folder, true).media.push(it);
    for (const d of pickedDocs) at(d.folder, true).docs.push(d);
    for (const it of library) at(it.folder, false).media.push(it);
    for (const d of libraryDocs) at(d.folder, false).docs.push(d);
    return [...m.values()];
  }, [picked, pickedDocs, library, libraryDocs, folder]);

  /** Kept in app, grouped the same way (by the folder / zip each file came from). */
  const keptPacks = useMemo(() => {
    const m = new Map<string, { title: string; items: ImportedItem[] }>();
    for (const it of imported) {
      const title = sourceOf(it.folder).pack || 'Archivos guardados';
      const p = m.get(title) ?? { title, items: [] };
      p.items.push(it);
      m.set(title, p);
    }
    return [...m.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  }, [imported]);

  const allKeptMedia = useMemo(() => imported.filter((i) => !isDocItem(i)).map(importedToMedia), [imported]);
  const durations = useDurations([...allKeptMedia, ...libPacks.flatMap((p) => p.media.filter((m) => !playabilityProblem(m.name)))]);
  const dur = (m: { name: string; size: number }) => fmtDuration(durationOf(durations, m.name, m.size));

  /** Kept packs in the chosen order; on Search only those matching the query. */
  const shownKept = useMemo(() => {
    let list = keptPacks;
    if (tab === 'search') list = list.filter((p) => matchesQuery([p.title, ...p.items.map((i) => i.name)].join(' '), query));
    return sortPacks(list, tab === 'home' ? sort : 'az', (p) => ({
      title: p.title,
      added: Math.max(...p.items.map((i) => i.addedAt)),
      time: packTimes[p.title] ?? 0,
    }));
  }, [keptPacks, packTimes, sort, tab, query]);

  /** Quizzes made for one of these media files. */
  const quizzesFor = (media: { name: string }[]) => quizzes.filter((q) => q.mediaName && media.some((m) => sameBase(m.name, q.mediaName)));
  const packedQuizIds = new Set([
    ...libPacks.flatMap((p) => quizzesFor(p.media)),
    ...keptPacks.flatMap((p) => quizzesFor(p.items.filter((i) => !isDocItem(i)))),
  ].map((q) => q.id));
  const looseQuizzes = quizzes.filter((q) => !packedQuizIds.has(q.id));

  const quizRow = (q: CachedQuiz, actions?: PackRow['actions']): PackRow => ({
    key: `quiz:${q.id}`,
    type: 'quiz',
    title: q.title,
    detail: `${q.itemCount} preguntas · tarjetas y preguntas, también durante el vídeo`,
    onOpen: () => void openStudy(q),
    actions,
  });

  /** One quiz row per quiz in the pack: the cached quiz if known, else read from the pack's .quiz.json when opened. */
  const quizRowsFor = (media: MediaItem[]): PackRow[] => {
    const rows: PackRow[] = [];
    const seen = new Set<string>();
    for (const q of quizzesFor(media)) {
      seen.add(baseOf(q.mediaName).toLowerCase());
      rows.push(quizRow(q));
    }
    for (const m of media) {
      const b = baseOf(m.name).toLowerCase();
      if (!m.getQuizJson || seen.has(b)) continue;
      seen.add(b);
      const getQuiz = m.getQuizJson;
      rows.push({
        key: `quizfile:${m.id}`,
        type: 'quiz',
        title: displayTitle(m.name),
        detail: 'Test · tarjetas y preguntas, también durante el vídeo',
        onOpen: async () => {
          try {
            const res = await cacheQuiz(await (await getQuiz()).text());
            setQuizzes(await listCachedQuizzes());
            onStudy(res.quiz, res.warnings, media.find((x) => sameBase(x.name, m.name) && x.kind === 'video') ?? m);
          } catch (e) {
            setMessage(`No se pudo abrir el test: ${e instanceof Error ? e.message : e}`);
          }
        },
      });
    }
    return rows;
  };

  const packSub = (n: number, size: number, extra = '') => `${n} archivo${n === 1 ? '' : 's'} · ${formatBytes(size)}${extra}`;
  const zipBtn = (pack: Pack) => {
    const job = jobOf(jobs, `zip:${pack.key}`);
    if (job.queuedAt) return <QueuedButton n={job.queuedAt} onCancel={() => cancelJob(`zip:${pack.key}`)} />;
    return (
    <button
      className="btn small-btn zip-btn"
      aria-label={`Guardar ${pack.title} como zip`}
      title="Guardar el pack entero como un zip en el dispositivo (Archivos, Descargas…)"
      disabled={!!job.running}
      onClick={() => savePackZip(pack)}
    >
      {job.running ? (
        `${job.running.label} ${Math.round(job.running.p * 100)}%`
      ) : (
        <>
          <Icon name="download" size={16} /> Guardar como zip
        </>
      )}
    </button>
    );
  };

  return (
    <div className="home">
      <header className="home-top">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
        <h1>Chapter Player</h1>
        <div className="spacer" />
        <button className="icon-btn" onClick={onVRSettings} aria-label="Ajustes del visor VR" title="Ajustes del visor VR">
          <Icon name="vr" />
        </button>
        <button className="icon-btn" onClick={onHelp} aria-label="Ayuda" title="Ayuda">
          <Icon name="help" />
        </button>
      </header>

      {tab === 'device' && (
      <section className="actions">
        {canPickFolder() && (
          <button className="btn primary" onClick={openFolder}>
            <Icon name="folder" size={18} /> Abrir carpeta
          </button>
        )}
        {needsPermission && folder && (
          <button className="btn" onClick={reopenFolder}>
            <Icon name="refresh" size={18} /> Volver a abrir «{folder.name}»
          </button>
        )}
        <button className={`btn ${canPickFolder() ? '' : 'primary'}`} onClick={() => fileInput.current?.click()}>
          <Icon name="file" size={18} /> Abrir archivo(s)
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={FILE_ACCEPT}
          hidden
          onChange={(e) => {
            if (e.target.files) void handlePicked(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={anyInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void handlePicked(e.target.files);
            e.target.value = '';
          }}
        />
        <button className="linkish small" onClick={() => anyInput.current?.click()}>
          ¿Los .vtt salen en gris? Elige «cualquier tipo de archivo»
        </button>
        {canPickFolder() && <span className="muted small hide-touch">…o suelta archivos en cualquier sitio</span>}
      </section>
      )}
      {tab === 'device' && libPacks.length === 0 && !scanning && (
        <p className="muted small">Los archivos de este móvil u ordenador que abras aquí aparecen abajo (no se copian a la app). Para tenerlos sin conexión a un toque, usa «Guardar en la app».</p>
      )}

      {message && (
        <div className="notice" role="status">
          <span>{message}</span>
          <button className="icon-btn" aria-label="Cerrar aviso" onClick={() => setMessage(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {pending && (
        <div className="notice" role="status">
          <span>
            Vuelve a elegir «{pending.name}» para seguir en {formatTime(pending.position)}.
          </span>
          <button className="icon-btn" aria-label="Cancelar" onClick={() => setPending(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}

      {tab === 'home' && resumes.length > 0 && (
        <section>
          <h2>
            Seguir viendo
            {resumes.length > 3 && (
              <button className="linkish small" onClick={() => setAllContinue(!allContinue)}>
                {allContinue ? 'Ver menos' : `Ver todo (${Math.min(30, resumes.length)})`}
              </button>
            )}
          </h2>
          <ul className="list">
            {resumes.slice(0, allContinue ? 30 : 3).map((r) => {
              const pct = r.duration > 0 ? (r.finished ? 100 : (r.position / r.duration) * 100) : 0;
              const avail = isAvailable(r);
              return (
                <li key={r.key} className="row">
                  <button className="row-main" onClick={() => continueItem(r)}>
                    <span className="row-title">{displayTitle(r.name)}</span>
                    <span className="row-sub muted small">
                      {r.finished ? 'Terminado · empieza de nuevo' : `${formatTime(r.position)} / ${formatTime(r.duration)}`}
                      {r.chapterTitle && !r.finished ? ` · ${r.chapterTitle}` : ''}
                      {!avail && <em className="pick-again"> · Vuelve a elegir el archivo para seguir</em>}
                    </span>
                    <span className="progress">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={`Quitar ${r.name} de Seguir viendo`}
                    title="Quitar de la lista"
                    onClick={async () => {
                      await deleteResume(r.key);
                      await refresh();
                    }}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === 'device' && looseQuizzes.length > 0 && (
        <section>
          <h2>Estudiar</h2>
          <ul className="list">
            {looseQuizzes.map((q) => {
              const media = mediaForQuiz(q);
              return (
                <li key={q.id} className="row">
                  <button className="row-main" onClick={() => void openStudy(q)}>
                    <span className="row-title">
                      <Icon name="quiz" size={16} /> {q.title}
                    </span>
                    <span className="row-sub muted small">
                      {q.itemCount} questions{media ? ' · vídeo disponible' : ' · funciona sin el vídeo'}
                    </span>
                  </button>
                  <button className="icon-btn" aria-label={`Quitar el test ${q.title}`} title="Quitar test" onClick={() => void removeQuiz(q)}>
                    <Icon name="trash" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === 'device' && (libPacks.length > 0 || scanning) && (
        <section>
          <h2>
            Abiertos {scanning && <span className="muted small">buscando…</span>}
            {folder && !scanning && (
              <>
                <button className="linkish small" onClick={() => scan(folder)}>
                  Volver a buscar
                </button>
                <button
                  className="linkish small"
                  onClick={async () => {
                    await forgetFolder();
                    setFolder(null);
                    setLibrary([]);
                    setLibraryDocs([]);
                  }}
                >
                  Olvidar carpeta
                </button>
              </>
            )}
          </h2>
          {libPacks.map((pack) => {
            const keptAll =
              pack.media.every((it) => playabilityProblem(it.name) || imported.some((i) => !isDocItem(i) && sameFile(i, it))) &&
              pack.docs.every((d) => imported.some((i) => isDocItem(i) && sameFile(i, d)));
            const keepJob = jobOf(jobs, `keep:${pack.key}`);
            const size = [...pack.media, ...pack.docs].reduce((s, f) => s + f.size, 0);
            const rows: PackRow[] = [
              ...pack.media.map(
                (it): PackRow => ({
                  key: it.id,
                  type: it.kind,
                  source: isSourceFolder(it.folder),
                  title: displayTitle(it.name),
                  detail: [`${it.ext.toUpperCase()} · ${formatBytes(it.size)}`, dur(it), sidecarList(it)].filter(Boolean).join(' · '),
                  onOpen: () => onOpen(it),
                  problem: playabilityProblem(it.name),
                }),
              ),
              ...pack.docs.map((d) => docRow(d, onOpenDoc)),
              ...quizRowsFor(pack.media),
            ];
            return (
              <PackView
                key={pack.key}
                title={pack.title}
                sub={packSub(
                  pack.media.length + pack.docs.length,
                  size,
                  [totalsLine(durations, pack.media), keptAll ? 'guardado en la app' : 'sin guardar: la próxima vez vuelve a abrirlo desde el archivo'].filter(Boolean).map((x) => ` · ${x}`).join(''),
                )}
                rows={rows}
                progress={keepJob.running ? keepJob.running.p : null}
                actions={
                  <>
                    <PlayAllButton title={pack.title} media={pack.media} onPlay={onPlayAll} />
                    {!keptAll &&
                      (keepJob.queuedAt ? (
                        <QueuedButton n={keepJob.queuedAt} onCancel={() => cancelJob(`keep:${pack.key}`)} />
                      ) : (
                        <button
                          className="btn small-btn"
                          disabled={!!keepJob.running}
                          onClick={() => keepLibraryPack(pack)}
                          title="Copia todo el pack al almacenamiento de la app, para abrirlo a un toque, también sin conexión"
                        >
                          {keepJob.running ? `Guardando ${Math.round(keepJob.running.p * 100)}%` : 'Guardar en la app'}
                        </button>
                      ))}
                    {pack.media.length > 0 && zipBtn(pack)}
                  </>
                }
              />
            );
          })}
        </section>
      )}

      {tab === 'home' && (
        <>
          <div className="subtabs" role="tablist">
            {(['kept', 'online'] as const).map((v) => (
              <button key={v} role="tab" aria-selected={sub === v} className={sub === v ? 'on' : ''} onClick={() => setSub(v)}>
                {v === 'kept' ? 'Guardado en la app' : 'En línea'}
              </button>
            ))}
          </div>
          <div className="home-tools">
            <div className="chips" role="group" aria-label="Mostrar">
              {FILTERS.map(({ f, label }) => (
                <button key={f} className={`chip ${filter === f ? 'on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {label}
                </button>
              ))}
            </div>
            {sub === 'kept' && (
              <button className="btn small-btn zip-btn" onClick={() => zipInput.current?.click()} title="Guardar en la app un .zip de estudio de este dispositivo">
                <Icon name="file" size={16} /> Añadir zip
              </button>
            )}
            <input
              ref={zipInput}
              type="file"
              multiple
              accept=".zip,application/zip,application/x-zip-compressed"
              hidden
              onChange={(e) => {
                if (e.target.files) addZips(e.target.files);
                e.target.value = '';
              }}
            />
            {sub === 'online' && (
              <button
                className={`chip ${onlySaved ? 'on' : ''}`}
                aria-pressed={onlySaved}
                onClick={() => setOnlySaved(!onlySaved)}
                title="Ver solo los packs en línea que ya tienes guardados en la app"
              >
                Guardados
              </button>
            )}
            <select className="sort-select" aria-label="Ordenar packs" value={sort} onChange={(e) => setSort(e.target.value as PackSort)}>
              {(Object.keys(SORT_LABEL) as PackSort[]).map((k) => (
                <option key={k} value={k}>
                  {SORT_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          {sub === 'kept' &&
            [...(jobs.running?.key.startsWith('addzip:') ? [jobs.running.key] : []), ...jobs.queued.filter((q) => q.key.startsWith('addzip:')).map((q) => q.key)].map((key) => {
              const j = jobOf(jobs, key);
              const name = key.split(':')[1];
              return (
                <div key={key} className="notice" role="status">
                  <span>
                    {j.running ? `${j.running.label} ${Math.round(j.running.p * 100)}%` : `«${name}» en cola`}
                    {j.running && (
                      <span className="progress">
                        <span style={{ width: `${j.running.p * 100}%` }} />
                      </span>
                    )}
                  </span>
                  {j.running ? (
                    <CancelButton cancelling={j.running.cancelling} onCancel={() => cancelJob(key)} />
                  ) : (
                    <QueuedButton n={j.queuedAt} onCancel={() => cancelJob(key)} />
                  )}
                </div>
              );
            })}
        </>
      )}
      {tab === 'search' && (
        <input
          className="search-box"
          type="search"
          placeholder="Buscar packs y archivos"
          aria-label="Buscar packs y archivos"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      )}

      <div hidden={!((tab === 'home' && sub === 'online') || tab === 'search')}>
      <OnlinePacks
        filter={tab === 'home' ? filter : 'all'}
        query={tab === 'search' ? query : ''}
        sort={tab === 'home' ? sort : 'az'}
        packTimes={packTimes}
        onlySaved={tab === 'home' && onlySaved}
        bare={tab === 'home'}
        visible={visible}
        keepZip={keepZip}
        keepPack={keepPack}
        kept={imported}
        onOpen={onOpen}
        onPlayAll={onPlayAll}
        onOpenDoc={onOpenDoc}
        onStudy={onStudy}
        onQuizzesChanged={async () => setQuizzes(await listCachedQuizzes())}
        onMessage={setMessage}
      />
      </div>

      {((tab === 'home' && sub === 'kept') || (tab === 'search' && query.trim() !== '' && shownKept.length > 0)) && (
      <section>
        <h2 className={tab === 'home' ? 'bare-h2' : ''}>
          {tab === 'search' && 'Guardado en la app'}
          {tab === 'home' && imported.length > 0 && (
            <button className="linkish small" onClick={() => void removeAllKept()}>
              Borrar todo
            </button>
          )}
        </h2>
        {tab === 'home' && allKeptMedia.length > 0 && <p className="muted small">Todo lo guardado: {totalsLine(durations, allKeptMedia)}</p>}
        {imported.length === 0 ? (
          <p className="muted small">
            Aún no has guardado nada. Usa «Guardar en la app» en un pack para copiarlo (vídeo, audio, texto, test) al almacenamiento de la app y abrirlo a un toque,
            incluso sin conexión y después de que iOS cierre la app.
          </p>
        ) : (
          shownKept.map((pack) => {
            const media = pack.items.filter((i) => !isDocItem(i));
            const docs = pack.items.filter(isDocItem);
            const packQuizzes = quizzesFor(media);
            const size = pack.items.reduce((s, i) => s + i.files.reduce((t, f) => t + f.size, 0), 0);
            const asPack: Pack = {
              key: `kept:${pack.title}`,
              title: pack.title,
              folder: pack.title === 'Archivos guardados' ? '' : pack.title,
              media: media.map(importedToMedia),
              docs: docs.map(importedToDoc),
            };
            const trash = (it: ImportedItem) => (
              <button className="icon-btn" aria-label={`Borrar ${it.name} del almacenamiento de la app`} title="Borrar este archivo" onClick={() => void removeImported(it)}>
                <Icon name="trash" />
              </button>
            );
            const rows: PackRow[] = [
              ...media.map((it): PackRow => {
                const m = importedToMedia(it);
                return {
                  key: it.id,
                  type: m.kind,
                  source: isSourceFolder(m.folder),
                  title: displayTitle(it.name),
                  detail: [`${m.ext.toUpperCase()} · ${formatBytes(it.size)}`, dur(m), sidecarList(m)].filter(Boolean).join(' · '),
                  onOpen: () => onOpen(m),
                  actions: trash(it),
                };
              }),
              ...docs.map((it) => docRow(importedToDoc(it), onOpenDoc, trash(it))),
              ...quizRowsFor(asPack.media),
            ];
            return (
              <PackView
                key={pack.title}
                title={pack.title}
                sub={[
                  packSub(pack.items.length, size),
                  totalsLine(durations, media.map(importedToMedia)),
                  (sort === 'most' || sort === 'least') && tab === 'home' ? `${spent(packTimes[pack.title] ?? 0)} dedicados` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                rows={rows}
                filter={tab === 'home' ? filter : 'all'}
                open={(tab === 'search' && query.trim() !== '') || (tab === 'home' && filter !== 'all')}
                actions={
                  <>
                    <PlayAllButton title={pack.title} media={asPack.media} onPlay={onPlayAll} />
                    {media.length > 0 && zipBtn(asPack)}
                    <button
                      className="icon-btn"
                      aria-label={`Borrar el pack ${pack.title}`}
                      title="Borrar el pack entero del almacenamiento de la app"
                      onClick={() => void removeKeptPack(pack.title, pack.items, packQuizzes)}
                    >
                      <Icon name="trash" />
                    </button>
                  </>
                }
              />
            );
          })
        )}
        {tab === 'home' && imported.length > 0 && filter !== 'all' && !shownKept.some((p) => p.items.some((i) => passesFilter(keptType(i), filter))) && (
          <p className="muted small">Todavía no has guardado {FILTERS.find((x) => x.f === filter)!.label.toLowerCase()}.</p>
        )}
        {tab === 'home' && (
        <p className="muted small">
          {estimate ? `Espacio usado ${formatBytes(estimate.usage)} (archivos guardados ${formatBytes(estimate.kept)}) · libre unos ${formatBytes(Math.max(0, estimate.quota - estimate.usage))}` : ''}
          {backend ? ` · guardado como ${BACKEND_LABEL[backend]}` : ''}{' '}
          {estimate && estimate.leftovers + estimate.remoteCache > 1e6 && (
            <>
              · {formatBytes(estimate.leftovers + estimate.remoteCache)} sobrantes de descargas sin terminar o de archivos abiertos en línea{' '}
              <button className="linkish small" disabled={cleaning || jobsBusy()} onClick={() => void cleanUp()}>
                {cleaning ? 'Limpiando…' : 'Limpiar'}
              </button>{' '}
            </>
          )}
          <button className="linkish small" onClick={async () => setMessage((await requestPersist()) ? 'El almacenamiento es persistente: el navegador no lo borrará por su cuenta.' : 'El navegador no ha concedido almacenamiento persistente (puede que conserve tus archivos igualmente; instalar la app ayuda).')}>
            Comprobar persistencia
          </button>
        </p>
        )}
      </section>
      )}
    </div>
  );
}
