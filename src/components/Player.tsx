import { addPackTime, flushPackTime } from '../lib/packTime';
import { durationOf, noteDuration, useDurations } from '../lib/durations';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MediaItem } from '../lib/media';
import { isIOS, playabilityProblem } from '../lib/media';
import { blobSource, loadChapters, parseVtt, vttToChapters, cueText, type Chapter, type ChapterSource, type Cue } from '../lib/chapters';
import { chapterIndexAt, formatTime, nextChapterTime, PREV_RESTART_THRESHOLD, prevChapterTime } from '../lib/chapterNav';
import { isFinished, resumeKey, resumePosition, type ResumeState } from '../lib/resume';
import { getResume, saveResume } from '../lib/resumeStore';
import { displayTitle, drawCover, hashHue } from '../lib/cover';
import { Icon } from './Icons';
import { SeekBar } from './SeekBar';
import { ChaptersPanel } from './ChaptersPanel';
import { ReadAlong } from './ReadAlong';
import { VRHost } from './VRHost';
import { QuizOverlay, type QuizPrompt } from './QuizOverlay';
import { cacheQuiz, getSettings, loadProgress, saveSettings } from '../lib/quiz/store';
import { askTimes, checkpointItems, crossedChapterEnd, crossedCheckpoints, RECENT_MS } from '../lib/quiz/trigger';
import { loadQuizTiming, onSettingsChange } from '../lib/settings';
import { progressKey } from '../lib/quiz/srs';
import type { ItemProgress, PlaybackMode, Quiz, QuizItem, QuizSettings } from '../lib/quiz/types';
import { buildTimeline, locate, locateChapter, rememberPlayAll, type Playlist } from '../lib/playlist';
import { NO_ZOOM, clampZoom, panZoom, pinchZoom, snapZoom, visiblePicture, zoomBox, type Pt, type Zoom } from '../lib/zoom';

interface Props {
  item: MediaItem;
  /** Start here instead of the saved position ("Watch this part" from Study). */
  startAt?: number;
  /** "Play all": the pack's videos one after another on one timeline, starting with `item`. */
  playlist?: Playlist;
  onClose: () => void;
  onStudy?: (quiz: Quiz, warnings: string[], item: MediaItem) => void;
}

const MODE_LABEL: Record<PlaybackMode, string> = { off: 'No', end: 'Al final de cada capítulo', checkpoints: 'En los puntos de control' };

/** Same query as the CSS: text panel below the player (portrait / narrow) instead of beside it. */
const STACKED = '(max-aspect-ratio: 1/1)';

const SOURCE_LABEL: Record<ChapterSource, string> = {
  vtt: 'de .chapters.vtt',
  chpl: 'incrustados (Nero)',
  'qt-track': 'incrustados (QuickTime)',
  id3: 'incrustados (ID3)',
  none: '',
};

const SAVE_EVERY_MS = 5000;
const HIDE_AFTER_MS = 3000;
const clampRate = (r: number) => Math.round(Math.min(3, Math.max(0.5, r)) * 10) / 10;

type MediaEl = HTMLVideoElement;
type PipVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (m: string) => boolean;
  webkitSetPresentationMode?: (m: 'inline' | 'picture-in-picture' | 'fullscreen') => void;
  webkitPresentationMode?: string;
};
const inPip = (v: HTMLVideoElement | null) =>
  !!v && (document.pictureInPictureElement === v || (v as PipVideo).webkitPresentationMode === 'picture-in-picture');
const pipSupported = () =>
  typeof document !== 'undefined' &&
  (!!document.pictureInPictureEnabled || typeof (HTMLVideoElement.prototype as PipVideo).webkitSetPresentationMode === 'function');
/** Opened from the home screen (installed app) rather than a browser tab. */
const isStandalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
/**
 * Whether this video may really go to PiP. iOS home-screen apps expose the PiP API but refuse it
 * (webkitSupportsPresentationMode('picture-in-picture') = false; WebKit bug 303885, open as of iOS 26.6).
 */
const pipAllowed = (v: HTMLVideoElement) => {
  const w = v as PipVideo;
  if (typeof w.webkitSupportsPresentationMode === 'function') return w.webkitSupportsPresentationMode('picture-in-picture');
  return !!document.pictureInPictureEnabled && !v.disablePictureInPicture;
};
const PIP_BLOCKED_IOS_APP =
  'El iPhone no permite imagen en imagen en las apps añadidas a la pantalla de inicio (es un límite de Apple). Al salir de la app el sonido sigue sonando. Para un minirreproductor flotante, abre la web en una pestaña de Safari (los archivos guardados en la app no se comparten con Safari).';

/** Reset a cue's geometry to the movie default (bottom line, centred, full width). */
function centreCue(c: TextTrackCue) {
  const v = c as VTTCue;
  try {
    if ('line' in v) {
      v.snapToLines = true;
      v.line = 'auto';
      v.position = 'auto';
      v.size = 100;
      v.align = 'center';
    }
  } catch {
    /* read-only cue implementation */
  }
}

/** The round arrow with a 10 inside. */
function Skip10({ forward }: { forward?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        transform={forward ? 'matrix(-1 0 0 1 24 0)' : undefined}
        d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"
      />
      <text x="12" y="15.6" textAnchor="middle" fontSize="7" fontWeight="700" letterSpacing="-0.3">
        10
      </text>
    </svg>
  );
}

export function Player({ item: firstItem, startAt: firstStartAt, playlist, onClose, onStudy }: Props) {
  // Play all: which video is on. The player (and its media element) stays; only the file changes, so iOS keeps
  // letting it play without a new tap.
  const [part, setPart] = useState<{ index: number; startAt?: number; paused?: boolean }>(() => ({
    index: Math.max(0, playlist?.items.indexOf(firstItem) ?? 0),
    startAt: firstStartAt,
  }));
  const item = playlist ? playlist.items[part.index] : firstItem;
  const startAt = part.startAt;
  const itemRef = useRef(item);
  itemRef.current = item;
  const ios = useMemo(isIOS, []);
  const isVideo = item.kind === 'video';
  const mediaRef = useRef<MediaEl>(null);
  // Background play for video (see CLAUDE.md "Leaving the app during video"): the real <video>, a hidden <audio>
  // on the same file that takes over while the app is in the background, and whether it is active. While it is,
  // mediaRef points at the <audio>, so every control (lock screen, chapters, saving) drives it.
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement>(null);
  const bgActiveRef = useRef(false);
  const handingOffRef = useRef(false);
  const userPauseAtRef = useRef(0);
  const [pip, setPip] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const [url, setUrl] = useState<string>();
  const [captionsUrl, setCaptionsUrl] = useState<string>();
  const [error, setError] = useState<string | null>(() => playabilityProblem(item.name));
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterSource, setChapterSource] = useState<ChapterSource>('none');
  const [cues, setCues] = useState<Cue[]>([]);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [hasTextTrack, setHasTextTrack] = useState(false);
  const trackElRef = useRef<HTMLTrackElement>(null);
  const chosenTrackRef = useRef<TextTrack | null>(null);
  const [videoCaption, setVideoCaption] = useState('');
  const nativeFsRef = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef(false);
  // pinch zoom (video)
  const [zoom, setZoomState] = useState<Zoom>(NO_ZOOM);
  const zoomRef = useRef<Zoom>(NO_ZOOM);
  const [zoomAnim, setZoomAnim] = useState(false);
  const [zoomGesture, setZoomGesture] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [panel, setPanel] = useState(false);
  // Read along: the media's <name>.pdf beside the player. On/off and the divider are remembered for all files.
  const [reading, setReading] = useState(() => localStorage.getItem('readAlong') === '1');
  const readOpen = reading && !!item.getPdf;
  const [split, setSplit] = useState(() => ({
    w: Number(localStorage.getItem('readSplitW')) || 0.42,
    h: Number(localStorage.getItem('readSplitH')) || 0.55,
  }));
  const toggleReading = useCallback(() => {
    setReading((r) => {
      localStorage.setItem('readAlong', r ? '0' : '1');
      return !r;
    });
  }, []);
  const chapterTitles = useMemo(() => chapters.map((c) => c.title), [chapters]);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [toast, setToast] = useState<{ at: number } | null>(null);
  const [pipNote, setPipNote] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [vr, setVr] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  // quiz (docs/QUIZ.md §5)
  const [quiz, setQuiz] = useState<{ quiz: Quiz; warnings: string[] } | null>(null);
  const [quizSettings, setQuizSettings] = useState<QuizSettings>({ playback: 'off', mustAnswer: false });
  const [quizMenu, setQuizMenu] = useState(false);
  const [prompt, setPrompt] = useState<QuizPrompt | null>(null);
  const [missed, setMissed] = useState<QuizItem[]>([]);
  const quizRef = useRef<Quiz | null>(null);
  const quizSettingsRef = useRef(quizSettings);
  const quizProgressRef = useRef(new Map<string, ItemProgress>());
  const promptRef = useRef<QuizPrompt | null>(null);
  const prevTimeRef = useRef(0);
  quizSettingsRef.current = quizSettings;
  promptRef.current = prompt;
  /** Item id → second at which it is asked in Checkpoints mode (file checkpoint + the Settings delay / sentence end). */
  const askAtRef = useRef(new Map<string, number>());
  const [timing, setTiming] = useState(loadQuizTiming);
  useEffect(() => onSettingsChange(() => setTiming(loadQuizTiming())), []);
  useEffect(() => {
    if (!quiz) return;
    const q = quiz.quiz;
    const chs = q.chapters.length ? q.chapters : chapters.map((c, i) => ({ index: i + 1, title: c.title, start: c.start }));
    askAtRef.current = askTimes(q.items, {
      ...timing,
      cues: cues.map((c) => ({ start: c.start, end: c.end, text: cueText(c.text) })),
      chapters: chs,
      duration,
    });
  }, [quiz, cues, chapters, duration, timing]);

  const fileRef = useRef<File | null>(null);
  const keyRef = useRef<string | null>(null);
  const savedRef = useRef<ResumeState | null>(null);
  const readyRef = useRef(false);
  /** Play all: the next video's file, asked for ahead of time so the change is quick (online: downloaded). */
  const nextFileRef = useRef<{ item: MediaItem; file: Promise<File | null> } | null>(null);
  const lastElRef = useRef<HTMLMediaElement | null>(null);
  const skipSeekSaveRef = useRef(false);
  const chaptersRef = useRef<Chapter[]>([]);
  const lastIdxRef = useRef(-1);
  chaptersRef.current = chapters;

  // Play all: one timeline over all the videos. `scrub` and the seek bar are in its seconds; `time` and
  // `chapters` stay those of the video that is on (quiz, captions and the PDF use them).
  const knownDurations = useDurations(playlist?.items.map((i) => ({ name: i.name, size: i.size, kind: i.kind })) ?? []);
  const [partChapters, setPartChapters] = useState<Record<string, Chapter[]>>({});
  useEffect(() => {
    if (!playlist) return;
    let cancelled = false;
    for (const it of playlist.items) {
      void (async () => {
        const vtt = (await it.getChaptersVtt?.().then((f) => f.text())) ?? null;
        const chs = vtt ? vttToChapters(vtt) : playlist.online ? [] : (await loadChapters(blobSource(await it.getFile()))).chapters;
        if (!cancelled && chs.length) setPartChapters((m) => ({ ...m, [it.id]: chs }));
      })().catch(() => undefined); // shown as one chapter until it is opened
    }
    return () => {
      cancelled = true;
    };
  }, [playlist]);
  const timeline = useMemo(
    () =>
      playlist
        ? buildTimeline(
            playlist.items.map((it, i) => {
              const chs = i === part.index && chapters.length ? chapters : partChapters[it.id] ?? [];
              const known = durationOf(knownDurations, it.name, it.size) ?? chs[chs.length - 1]?.end ?? 0;
              return { title: displayTitle(it.name), duration: i === part.index && duration > 0 ? duration : known, chapters: chs };
            }),
          )
        : null,
    // knownDurations is one shared Map: its size tells when it has grown
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playlist, part.index, chapters, partChapters, knownDurations.size, duration],
  );
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const partIndexRef = useRef(part.index);
  partIndexRef.current = part.index;
  const offset = timeline?.starts[part.index] ?? 0;
  const barChapters = timeline?.chapters ?? chapters;
  const barDuration = timeline?.total ?? duration;
  const barIdx = chapterIndexAt(barChapters, scrub ?? offset + time);

  const chapterIdx = chapterIndexAt(chapters, timeline ? time : (scrub ?? time));
  const chapter = chapterIdx >= 0 ? chapters[chapterIdx] : undefined;
  const title = displayTitle(item.name);

  // ---------- loading ----------
  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    readyRef.current = false;
    keyRef.current = null;
    (async () => {
      const next = nextFileRef.current?.item === item ? nextFileRef.current.file : null;
      nextFileRef.current = null;
      const file = (await next) ?? (await item.getFile());
      if (cancelled) return;
      fileRef.current = file;
      const u = URL.createObjectURL(file);
      urls.push(u);
      setUrl(u);
      const [chText, capText] = await Promise.all([
        item.getChaptersVtt?.().then((f) => f.text()).catch(() => null) ?? null,
        item.getCaptionsVtt?.().then((f) => f.text()).catch(() => null) ?? null,
      ]);
      if (item.getQuizJson) {
        void item
          .getQuizJson()
          .then((f) => f.text())
          .then(cacheQuiz)
          .then(async (q) => {
            if (cancelled) return;
            quizRef.current = q.quiz;
            quizProgressRef.current = await loadProgress(q.quiz.id);
            setQuizSettings(await getSettings(q.quiz));
            setQuiz(q);
          })
          .catch(() => undefined);
      }
      const res = await loadChapters(blobSource(file), chText);
      if (cancelled) return;
      setChapters(res.chapters);
      setChapterSource(res.source);
      if (capText) {
        setCues(parseVtt(capText));
        if (isVideo) {
          const cu = URL.createObjectURL(new Blob([capText], { type: 'text/vtt' }));
          urls.push(cu);
          setCaptionsUrl(cu);
        }
      }
    })().catch((e) => !cancelled && setError(`No se pudo abrir el archivo: ${e instanceof Error ? e.message : e}`));
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [item, isVideo]);

  // ---------- saving ----------
  const save = useCallback(() => {
    // lastElRef: React detaches mediaRef before unmount cleanups run, but the element still knows its position.
    const el = mediaRef.current ?? lastElRef.current;
    const key = keyRef.current;
    if (!el || !key || !readyRef.current) return;
    const d = el.duration;
    const pos = el.currentTime;
    const idx = chapterIndexAt(chaptersRef.current, pos);
    const state: ResumeState = {
      key,
      name: item.name,
      folder: item.folder,
      size: fileRef.current?.size ?? item.size,
      position: pos,
      duration: Number.isFinite(d) ? d : 0,
      chapterIndex: idx,
      chapterTitle: chaptersRef.current[idx]?.title ?? '',
      playbackRate: el.playbackRate,
      volume: el.volume,
      updatedAt: Date.now(),
      finished: el.ended || isFinished(pos, d),
      importedId: item.importedId ?? savedRef.current?.importedId,
    };
    savedRef.current = state;
    void saveResume(state);
  }, [item]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(save, SAVE_EVERY_MS);
    return () => window.clearInterval(id);
  }, [playing, save]);

  // time spent per pack (Home's sort): wall-clock seconds while the media plays, background audio included
  useEffect(() => {
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const el = mediaRef.current;
      if (el && !el.paused) void addPackTime(item.folder, Math.min(2, (now - last) / 1000));
      last = now;
    }, 1000);
    return () => {
      window.clearInterval(id);
      flushPackTime();
    };
  }, [item]);

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      save(); // leaving the player, or this video when playing all
    };
  }, [save]);
  useEffect(
    () => () => {
      lastElRef.current?.pause(); // a detached media element would otherwise keep playing
      videoElRef.current?.pause();
      bgAudioRef.current?.pause();
      if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => undefined);
    },
    [],
  );

  // ---------- media events ----------
  const onLoadedMetadata = async (el: MediaEl) => {
    if (isVideo && el !== (bgAudioRef.current as unknown as MediaEl)) videoElRef.current = el;
    // Playing all in the background, both elements load the next file; the one in charge goes on.
    if (el !== mediaRef.current) return;
    lastElRef.current = el;
    const file = fileRef.current;
    const d = el.duration;
    setDuration(d);
    if (!file) return;
    noteDuration(item.name, file.size, d);
    const key = resumeKey(item.name, file.size, d);
    keyRef.current = key;
    const saved = await getResume(key);
    if (itemRef.current !== item) return; // another video was picked meanwhile
    savedRef.current = saved;
    if (saved && !changedRef.current) {
      const r = clampRate(saved.playbackRate || 1);
      el.playbackRate = r;
      el.defaultPlaybackRate = r;
      setRate(r);
      if (!ios && saved.volume >= 0 && saved.volume <= 1) {
        el.volume = saved.volume;
        setVolume(saved.volume);
      }
    }
    const pos = startAt !== undefined ? Math.min(Math.max(0, startAt), Math.max(0, d - 1)) : resumePosition(saved, d);
    if (pos > 0) {
      skipSeekSaveRef.current = true;
      el.currentTime = pos;
      setTime(pos);
      if (startAt === undefined) setToast({ at: pos });
    }
    if (changedRef.current) {
      // same speed as the video before
      el.defaultPlaybackRate = rateRef.current;
      el.playbackRate = rateRef.current;
    }
    prevTimeRef.current = pos;
    readyRef.current = true;
    if (playlist) rememberPlayAll(playlist.title, item.name);
    if (!part.paused) el.play().catch(() => undefined);
  };

  const onTimeUpdate = () => {
    const el = mediaRef.current!;
    if (!readyRef.current && playlist) return; // the video before, still on screen while the next one loads
    setTime(el.currentTime);
    checkQuiz(el);
    const next = playlist?.items[part.index + 1];
    if (next && !nextFileRef.current && el.currentTime > el.duration / 2)
      nextFileRef.current = { item: next, file: next.getFile().catch(() => null) };
    const idx = chapterIndexAt(chaptersRef.current, el.currentTime);
    if (idx !== lastIdxRef.current) {
      const first = lastIdxRef.current === -1;
      lastIdxRef.current = idx;
      if (!first) save();
    }
  };

  /** Ask questions at checkpoints / chapter ends during normal playback (never after a seek). */
  function checkQuiz(el: HTMLMediaElement) {
    const prev = prevTimeRef.current;
    const cur = el.currentTime;
    prevTimeRef.current = cur;
    const q = quizRef.current;
    const mode = quizSettingsRef.current.playback;
    if (!q || mode === 'off' || !readyRef.current || promptRef.current || el.paused || el.seeking) return;
    const now = Date.now();
    const fresh = (it: QuizItem) => {
      const p = quizProgressRef.current.get(progressKey(q.id, it.id));
      // answered right recently: don't ask again (rewinds and the resume rewind would loop otherwise)
      return !(p && p.box > 1 && now - p.lastAnsweredAt < RECENT_MS);
    };
    let items: QuizItem[] = [];
    let reason: QuizPrompt['reason'] = 'checkpoint';
    if (mode === 'checkpoints') items = crossedCheckpoints(prev, cur, checkpointItems(q.items), (it) => askAtRef.current.get(it.id) ?? Infinity).filter(fresh);
    else {
      const ch = crossedChapterEnd(prev, cur, q.chapters, el.duration);
      if (ch !== null) {
        reason = 'end';
        const due = (it: QuizItem) => (quizProgressRef.current.get(progressKey(q.id, it.id))?.due ?? 0) <= now;
        items = q.items.filter((it) => it.chapter === ch && fresh(it));
        items = [...items.filter(due), ...items.filter((it) => !due(it))].slice(0, 5);
      }
    }
    if (!items.length) return;
    if (document.visibilityState === 'hidden') {
      // screen locked / app in the background: keep playing, ask later
      setMissed((m) => [...m, ...items.filter((it) => !m.includes(it))]);
      return;
    }
    el.pause();
    promptRef.current = { items, pos: 0, reason };
    setPrompt(promptRef.current);
  }

  const onMediaError = () => {
    const el = mediaRef.current;
    const code = el?.error?.code;
    setError(
      playabilityProblem(item.name) ??
        (code === 4
          ? `${ios ? 'El iPhone' : 'Este navegador'} no puede reproducir este archivo (${item.ext.toUpperCase()}). El formato o el códec no es compatible.`
          : `Falló la reproducción${el?.error?.message ? `: ${el.error.message}` : '.'}`),
    );
  };

  // ---------- play all: changing video ----------
  const changedRef = useRef(false);
  const rateRef = useRef(1);
  rateRef.current = rate;
  const goPart = useCallback(
    (index: number, at: number, keepPaused = false) => {
      const next = playlist?.items[index];
      if (!next || next === itemRef.current) return;
      const el = mediaRef.current;
      const paused = keepPaused && !!el?.paused && !el.ended;
      if (el && !el.paused) {
        userPauseAtRef.current = Date.now(); // not the system pausing a hidden app: no hand-over to the audio
        el.pause();
      }
      save();
      // from here until the new file is ready nothing is saved: the element still shows the old one
      keyRef.current = null;
      readyRef.current = false;
      changedRef.current = true;
      if (next.kind !== itemRef.current.kind) bgActiveRef.current = false;
      setPart({ index, startAt: at, paused });
      setTime(at);
      setDuration(0);
      setChapters([]);
      setChapterSource('none');
      setCues([]);
      setCaptionsUrl(undefined);
      setVideoCaption('');
      setQuiz(null);
      quizRef.current = null;
      quizProgressRef.current = new Map();
      askAtRef.current = new Map();
      promptRef.current = null;
      setPrompt(null);
      setMissed([]);
      setQuizMenu(false);
      setToast(null);
      setError(playabilityProblem(next.name));
      lastIdxRef.current = -1;
    },
    [playlist, save],
  );
  /** A second of the whole timeline (play all), or of the file. */
  const seekBar = useCallback(
    (t: number) => {
      const tl = timelineRef.current;
      if (!tl) return seekTo(t);
      const to = locate(tl, t);
      if (to.index === partIndexRef.current) seekTo(to.t);
      else goPart(to.index, to.t, true);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goPart],
  );
  /** The end of a video: go on with the next one, once its last questions are answered. */
  const onMediaEnded = () => {
    setPlaying(false);
    save();
    if (!playlist || promptRef.current) return;
    if (part.index + 1 < playlist.items.length) goPart(part.index + 1, 0);
    else rememberPlayAll(playlist.title, null);
  };

  // ---------- actions ----------
  const seekTo = useCallback((t: number) => {
    const el = mediaRef.current;
    if (!el) return;
    const d = Number.isFinite(el.duration) ? el.duration : t;
    el.currentTime = Math.min(Math.max(0, t), Math.max(0, d - 0.05));
    setTime(el.currentTime);
  }, []);
  const skip = useCallback(
    (delta: number) => {
      const at = (mediaRef.current?.currentTime ?? 0) + delta;
      const tl = timelineRef.current;
      if (tl) seekBar(tl.starts[partIndexRef.current] + at);
      else seekTo(at);
    },
    [seekTo, seekBar],
  );
  const togglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else {
      userPauseAtRef.current = Date.now();
      el.pause();
    }
  }, []);
  const prevChapter = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    const tl = timelineRef.current;
    const i = partIndexRef.current;
    if (tl && i > 0 && el.currentTime <= PREV_RESTART_THRESHOLD) {
      const to = locateChapter(tl, tl.firstChapter[i] - 1); // the last chapter of the video before
      return goPart(to.index, to.t);
    }
    if (!chaptersRef.current.length) return seekTo(0);
    seekTo(prevChapterTime(chaptersRef.current, el.currentTime));
  }, [seekTo, goPart]);
  const nextChapter = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    const t = nextChapterTime(chaptersRef.current, el.currentTime);
    if (t !== null) seekTo(t);
    else goPart(partIndexRef.current + 1, 0);
  }, [seekTo, goPart]);
  const playChapter = useCallback(
    (i: number) => {
      const tl = timelineRef.current;
      const to = tl ? locateChapter(tl, i) : { index: partIndexRef.current, t: chaptersRef.current[i]?.start ?? 0 };
      if (to.index !== partIndexRef.current) return goPart(to.index, to.t);
      seekTo(to.t);
      void mediaRef.current?.play().catch(() => undefined);
    },
    [seekTo, goPart],
  );
  /** Close the speed and test menus. */
  const closeMenus = useCallback(() => {
    setSpeedOpen(false);
    setQuizMenu(false);
  }, []);
  const setSpeed = useCallback(
    (r: number) => {
      const el = mediaRef.current;
      const v = clampRate(r);
      if (el) {
        el.playbackRate = v;
        el.defaultPlaybackRate = v;
      }
      setRate(v);
      save();
    },
    [save],
  );
  const changeVolume = useCallback((v: number) => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = Math.min(1, Math.max(0, v));
    if (el.volume > 0) el.muted = false;
  }, []);
  const toggleMute = useCallback(() => {
    const el = mediaRef.current;
    if (el) el.muted = !el.muted;
  }, []);
  const toggleFullscreen = useCallback(() => {
    const root = rootRef.current;
    const el = mediaRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (root?.requestFullscreen) void root.requestFullscreen().catch(() => el?.webkitEnterFullscreen?.());
    else el?.webkitEnterFullscreen?.(); // iPhone: only the video element can go fullscreen
  }, []);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // ---------- captions ----------
  // A video can expose several text tracks: our sidecar <track> plus subtitle tracks embedded in the
  // MP4 (Safari shows those). Exactly one is used: the sidecar, else the first embedded one.
  // The browser doesn't draw it (mode 'hidden'): its own placement follows the cue / tx3g box
  // geometry and ended up off to the side on iPhone. We draw the line ourselves, centred near the
  // bottom of the picture (see captionBox). Only in iOS native fullscreen, where nothing of the page
  // is visible, the track is set to 'showing', with every cue's geometry reset to "centred, bottom".
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !isVideo) return;
    let chosen: TextTrack | null = null;
    const onCue = () => {
      const t = chosen;
      if (!t?.activeCues) return setVideoCaption('');
      const list = Array.from(t.activeCues);
      list.forEach(centreCue);
      setVideoCaption(list.map((c) => cueText((c as VTTCue).text ?? '')).join('\n'));
    };
    const apply = () => {
      const all = Array.from(el.textTracks).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
      const next = trackElRef.current?.track ?? all[0] ?? null;
      if (next !== chosen) {
        chosen?.removeEventListener('cuechange', onCue);
        next?.addEventListener('cuechange', onCue);
        chosen = next;
      }
      chosenTrackRef.current = chosen;
      for (const t of Array.from(el.textTracks)) {
        t.mode = t === chosen ? (nativeFsRef.current && captionsOn ? 'showing' : 'hidden') : 'disabled';
      }
      if (chosen?.cues) Array.from(chosen.cues).forEach(centreCue);
      setHasTextTrack(!!chosen);
      onCue();
    };
    const onBeginFs = () => {
      nativeFsRef.current = true;
      apply();
    };
    const onEndFs = () => {
      nativeFsRef.current = false;
      apply();
    };
    apply();
    el.textTracks.addEventListener?.('addtrack', apply);
    el.textTracks.addEventListener?.('removetrack', apply);
    el.addEventListener('loadedmetadata', apply);
    el.addEventListener('webkitbeginfullscreen', onBeginFs);
    el.addEventListener('webkitendfullscreen', onEndFs);
    return () => {
      chosen?.removeEventListener('cuechange', onCue);
      el.textTracks.removeEventListener?.('addtrack', apply);
      el.textTracks.removeEventListener?.('removetrack', apply);
      el.removeEventListener('loadedmetadata', apply);
      el.removeEventListener('webkitbeginfullscreen', onBeginFs);
      el.removeEventListener('webkitendfullscreen', onEndFs);
    };
  }, [captionsOn, captionsUrl, isVideo, url]);

  // Where to draw the video caption: centred on the visible picture (object-fit: contain), a little
  // above its bottom edge, and above the controls while they're shown. Font scales with the picture.
  const [captionBox, setCaptionBox] = useState<{ left: number; width: number; bottom: number; font: number } | null>(null);
  const layoutCaption = useCallback(() => {
    const v = mediaRef.current;
    if (!v || !isVideo) return;
    const w = v.clientWidth;
    const h = v.clientHeight;
    if (!w || !h) return;
    const aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    // the visible part of the picture (zoomed or not)
    const vis = visiblePicture(zoomRef.current, zoomBox(w, h, aspect));
    const below = h - (vis.top + vis.height);
    let bottom = below + vis.height * 0.06;
    const ctrl = controlsRef.current;
    if (!hiddenRef.current && ctrl) bottom = Math.max(bottom, ctrl.offsetHeight + 8);
    setCaptionBox({
      left: vis.left + vis.width * 0.05,
      width: vis.width * 0.9,
      bottom,
      font: Math.round(Math.min(34, Math.max(14, Math.min(vis.height, (vis.width * 9) / 16) * 0.055))),
    });
  }, [isVideo]);

  const activeCue = useMemo(() => {
    if (!cues.length) return '';
    const c = cues.find((q) => q.start <= time && time < q.end);
    return c ? cueText(c.text) : '';
  }, [cues, time]);

  // ---------- Media Session (lock screen, headphones, AirPods) ----------
  const artwork = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      drawCover(c, { title, chapter: '', caption: '', progress: 0 });
      return [{ src: c.toDataURL('image/png'), sizes: '512x512', type: 'image/png' }];
    } catch {
      return [];
    }
  }, [title]);

  // ---------- leaving the app during video: picture in picture, else keep the sound going ----------
  const togglePip = useCallback(async () => {
    const v = (videoElRef.current ?? mediaRef.current) as PipVideo | null;
    if (!v) return;
    if (!inPip(v) && !pipAllowed(v)) {
      setPipNote(ios && isStandalone() ? PIP_BLOCKED_IOS_APP : 'Este navegador no permite imagen en imagen con este vídeo.');
      return;
    }
    try {
      if (inPip(v)) {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else v.webkitSetPresentationMode?.('inline');
      } else if (typeof v.webkitSetPresentationMode === 'function') {
        // WebKit: its own call is the reliable one on iPhone; check that the mode really changed.
        v.webkitSetPresentationMode('picture-in-picture');
        window.setTimeout(() => {
          if (!inPip(v)) setPipNote(ios && isStandalone() ? PIP_BLOCKED_IOS_APP : 'La imagen en imagen no se ha iniciado. Pon el vídeo en marcha primero y vuelve a intentarlo.');
        }, 1500);
      } else await v.requestPictureInPicture();
    } catch (e) {
      setPipNote(`La imagen en imagen no se ha iniciado${e instanceof Error && e.message ? ` (${e.message})` : ''}. Pon el vídeo en marcha primero y vuelve a intentarlo.`);
    }
  }, [ios]);

  /** Hand playback to the hidden <audio> (same file, same position). Returns true if it took over. */
  const toBackgroundAudio = useCallback(() => {
    const v = videoElRef.current;
    const a = bgAudioRef.current;
    if (!v || !a || bgActiveRef.current || inPip(v) || nativeFsRef.current || v.ended) return false;
    a.currentTime = v.currentTime;
    a.playbackRate = v.playbackRate;
    a.defaultPlaybackRate = v.playbackRate;
    a.muted = v.muted;
    if (!ios) a.volume = v.volume;
    bgActiveRef.current = true;
    mediaRef.current = a as unknown as MediaEl;
    lastElRef.current = a;
    const started = a.play();
    handingOffRef.current = true;
    if (!v.paused) v.pause();
    handingOffRef.current = false;
    started.catch(() => {
      // Not allowed to start: stay on the (paused) video.
      bgActiveRef.current = false;
      mediaRef.current = v;
      lastElRef.current = v;
      setPlaying(false);
    });
    return true;
  }, [ios]);

  /** Back in the app: continue on the video from where the audio got to. */
  const fromBackgroundAudio = useCallback(() => {
    const v = videoElRef.current;
    const a = bgAudioRef.current;
    if (!bgActiveRef.current || !v || !a) return;
    const wasPlaying = !a.paused;
    handingOffRef.current = true;
    a.pause();
    handingOffRef.current = false;
    bgActiveRef.current = false;
    mediaRef.current = v;
    lastElRef.current = v;
    v.playbackRate = a.playbackRate;
    v.currentTime = a.currentTime;
    setTime(a.currentTime);
    if (wasPlaying) void v.play().catch(() => setPlaying(false));
    else setPlaying(false);
  }, []);

  useEffect(() => {
    if (!isVideo) return;
    const onVis = () => {
      const v = videoElRef.current;
      if (document.visibilityState === 'hidden') {
        // iPhone pauses an inline <video> when the app goes to the background; switch first.
        if (ios && v && !v.paused) toBackgroundAudio();
      } else fromBackgroundAudio();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [isVideo, ios, toBackgroundAudio, fromBackgroundAudio]);

  /** The system paused the video because the app went to the background (not the user, not the end). */
  const onVideoPause = () => {
    if (handingOffRef.current) {
      save();
      return false;
    }
    if (document.visibilityState === 'hidden' && Date.now() - userPauseAtRef.current > 1500 && toBackgroundAudio()) return true;
    return false;
  };

  // The hidden <audio> may only start later (without a tap) if it was started once during a tap: do that
  // silently on the first tap/key in the player.
  useEffect(() => {
    if (!isVideo || !url) return;
    const root = rootRef.current;
    if (!root) return;
    const unlock = () => {
      root.removeEventListener('pointerup', unlock, true);
      root.removeEventListener('keydown', unlock, true);
      const a = bgAudioRef.current;
      if (!a || bgActiveRef.current) return;
      a.muted = true;
      a.play()
        .then(() => {
          if (!bgActiveRef.current) a.pause();
        })
        .catch(() => undefined)
        .finally(() => {
          if (!bgActiveRef.current) a.muted = false;
        });
    };
    root.addEventListener('pointerup', unlock, true);
    root.addEventListener('keydown', unlock, true);
    return () => {
      root.removeEventListener('pointerup', unlock, true);
      root.removeEventListener('keydown', unlock, true);
    };
  }, [isVideo, url]);

  useEffect(() => {
    const v = videoElRef.current ?? (isVideo ? mediaRef.current : null);
    if (!v) return;
    v.setAttribute('autopictureinpicture', ''); // Safari/Chrome: go to PiP automatically where supported
    const sync = () => setPip(inPip(v));
    v.addEventListener('enterpictureinpicture', sync);
    v.addEventListener('leavepictureinpicture', sync);
    v.addEventListener('webkitpresentationmodechanged', sync);
    return () => {
      v.removeEventListener('enterpictureinpicture', sync);
      v.removeEventListener('leavepictureinpicture', sync);
      v.removeEventListener('webkitpresentationmodechanged', sync);
    };
  }, [isVideo, url]);

  // Chrome (Android / PC): automatic PiP when switching away while the video plays.
  useEffect(() => {
    if (!isVideo || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => void togglePip());
    } catch {
      return;
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, null);
      } catch {
        /* ignore */
      }
    };
  }, [isVideo, togglePip]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: chapter?.title ?? '',
      album: playlist?.title || item.folder || 'Chapter Player',
      artwork,
    });
  }, [title, chapter?.title, item.folder, playlist, artwork]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* unsupported action */
      }
    };
    set('play', () => void mediaRef.current?.play());
    set('pause', () => {
      userPauseAtRef.current = Date.now();
      mediaRef.current?.pause();
    });
    set('seekbackward', (d) => skip(-(d.seekOffset || 10)));
    set('seekforward', (d) => skip(d.seekOffset || 30));
    set('seekto', (d) => d.seekTime !== undefined && seekBar(d.seekTime));
    set('previoustrack', prevChapter);
    set('nexttrack', nextChapter);
    return () => {
      for (const a of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) set(a, null);
    };
  }, [skip, seekBar, prevChapter, nextChapter]);

  const syncPosition = useCallback(() => {
    const el = mediaRef.current;
    if (!el || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const d = el.duration;
    if (!Number.isFinite(d) || d <= 0) return;
    const tl = timelineRef.current;
    const total = Math.max(tl?.total ?? 0, d);
    const at = (tl?.starts[partIndexRef.current] ?? 0) + el.currentTime;
    try {
      navigator.mediaSession.setPositionState({ duration: total, playbackRate: el.playbackRate || 1, position: Math.min(at, total) });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    syncPosition();
  }, [playing, syncPosition]);

  // keep the lock-screen scrubber accurate even if timeupdate is throttled
  useEffect(() => {
    const id = window.setInterval(syncPosition, 5000);
    return () => window.clearInterval(id);
  }, [syncPosition]);

  // ---------- auto-hide controls over video ----------
  const hideTimer = useRef<number>(0);
  const poke = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    if (isVideo) {
      hideTimer.current = window.setTimeout(() => {
        const el = mediaRef.current;
        if (el && !el.paused) setControlsVisible(false);
      }, HIDE_AFTER_MS);
    }
  }, [isVideo]);
  useEffect(() => {
    if (!playing || panel || speedOpen || quizMenu) {
      window.clearTimeout(hideTimer.current);
      setControlsVisible(true);
    } else poke();
  }, [playing, panel, speedOpen, quizMenu, poke]);

  // ---------- keyboard ----------
  useEffect(() => {
    if (vr) return;
    const onKey = (e: KeyboardEvent) => {
      if (promptRef.current) return; // the question card has its own keys
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      // In the read-along panel the up/down/page keys scroll the text.
      if (t.closest('.reader') && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) return;
      const el = mediaRef.current;
      let handled = true;
      switch (e.key) {
        case ' ':
        case 'k':
          togglePlay();
          break;
        case 'ArrowLeft':
          if (e.shiftKey) prevChapter();
          else skip(-10);
          break;
        case 'ArrowRight':
          if (e.shiftKey) nextChapter();
          else skip(10);
          break;
        case 'ArrowUp':
          if (el && !ios) changeVolume(el.volume + 0.05);
          break;
        case 'ArrowDown':
          if (el && !ios) changeVolume(el.volume - 0.05);
          break;
        case '[':
          setSpeed((el?.playbackRate ?? 1) - 0.1);
          break;
        case ']':
          setSpeed((el?.playbackRate ?? 1) + 0.1);
          break;
        case '=':
          setSpeed(1);
          break;
        case 'f':
        case 'F':
          if (isVideo) toggleFullscreen();
          break;
        case 'm':
        case 'M':
          toggleMute();
          break;
        case 'c':
        case 'C':
          setPanel((p) => !p);
          break;
        case 't':
        case 'T':
          if (item.getPdf) toggleReading();
          break;
        case 'Escape':
          if (panel || speedOpen || quizMenu) {
            setPanel(false);
            closeMenus();
          } else if (toast) setToast(null);
          else handled = false;
          break;
        default:
          handled = false;
      }
      if (handled) {
        e.preventDefault();
        poke();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vr, ios, isVideo, panel, speedOpen, quizMenu, closeMenus, toast, item, toggleReading, togglePlay, prevChapter, nextChapter, skip, changeVolume, setSpeed, toggleFullscreen, toggleMute, poke]);

  // ---------- touch: double-tap left/right third ----------
  /** This press closed an open menu: it does nothing else (no pause, no hiding the controls). */
  const closedMenuRef = useRef(false);
  const onPressAnywhere = (e: React.PointerEvent<HTMLDivElement>) => {
    closedMenuRef.current = (speedOpen || quizMenu) && !(e.target as HTMLElement).closest('.speed-wrap, .quiz-menu-wrap');
    if (closedMenuRef.current) closeMenus();
  };
  const lastTap = useRef<{ t: number; zone: number }>({ t: 0, zone: -1 });
  const singleTapTimer = useRef<number>(0);
  const [tapFlash, setTapFlash] = useState<{ zone: number; n: number } | null>(null);
  const handleStageTap = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, .seek') || closedMenuRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const zone = Math.min(2, Math.floor(((e.clientX - r.left) / r.width) * 3));
    const now = performance.now();
    if (e.pointerType === 'mouse') {
      if (isVideo) togglePlay();
      poke();
      return;
    }
    if (isVideo && now - lastTap.current.t < 300 && zone === lastTap.current.zone && zone !== 1) {
      window.clearTimeout(singleTapTimer.current);
      skip(zone === 0 ? -10 : 10);
      setTapFlash((f) => ({ zone, n: (f?.n ?? 0) + 1 }));
      lastTap.current = { t: now, zone };
      return;
    }
    lastTap.current = { t: now, zone };
    window.clearTimeout(singleTapTimer.current);
    singleTapTimer.current = window.setTimeout(() => {
      if (!isVideo) return;
      if (controlsVisible && playing) setControlsVisible(false);
      else poke();
    }, 280);
  };
  // ---------- touch: pinch to zoom, drag to pan (video, like YouTube mobile) ----------
  const setZoom = useCallback((z: Zoom, animate = false) => {
    zoomRef.current = z;
    setZoomAnim(animate);
    setZoomState(z);
  }, []);
  const box = useCallback(() => {
    const v = mediaRef.current as HTMLVideoElement | null;
    const w = v?.clientWidth ?? 0;
    const h = v?.clientHeight ?? 0;
    const aspect = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
    return zoomBox(w, h, aspect);
  }, []);
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ kind: 'pinch' | 'pan'; start: Zoom; m0: Pt; d0: number; moved: boolean } | null>(null);
  const gestureUsed = useRef(false);
  const toStage = (e: React.PointerEvent<HTMLDivElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  };
  const startGesture = () => {
    const pts = Array.from(pointers.current.values());
    if (pts.length >= 2) {
      const [a, b] = pts;
      gesture.current = {
        kind: 'pinch',
        start: zoomRef.current,
        m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        moved: true,
      };
      gestureUsed.current = true;
      setZoomGesture(true);
    } else if (pts.length === 1 && zoomRef.current.s > 1.001) {
      gesture.current = { kind: 'pan', start: zoomRef.current, m0: pts[0], d0: 1, moved: false };
    } else gesture.current = null;
  };
  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isVideo || e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button, .seek')) return;
    if (pointers.current.size === 0) gestureUsed.current = false;
    pointers.current.set(e.pointerId, toStage(e));
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    startGesture();
  };
  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, toStage(e));
    const g = gesture.current;
    if (!g) return;
    const pts = Array.from(pointers.current.values());
    if (g.kind === 'pinch' && pts.length >= 2) {
      const [a, b] = pts;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setZoom(pinchZoom(g.start, g.m0, m, Math.hypot(a.x - b.x, a.y - b.y) / g.d0, box()));
    } else if (g.kind === 'pan' && pts.length === 1) {
      const dx = pts[0].x - g.m0.x;
      const dy = pts[0].y - g.m0.y;
      if (!g.moved && Math.hypot(dx, dy) < 8) return;
      g.moved = true;
      gestureUsed.current = true;
      setZoom(panZoom(g.start, dx, dy, box()));
    }
  };
  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return false;
    const wasPinch = gesture.current?.kind === 'pinch';
    if (wasPinch && pointers.current.size < 2) {
      setZoom(snapZoom(zoomRef.current, box()), true);
      setZoomGesture(false);
    }
    startGesture(); // a remaining finger continues as a pan
    return true;
  };
  const onStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const tracked = endPointer(e);
    // a pinch or pan isn't a tap (no play/pause toggle, no double-tap skip)
    if (tracked && (gestureUsed.current || pointers.current.size > 0)) return;
    handleStageTap(e);
  };
  const resetZoom = useCallback(() => setZoom(NO_ZOOM, true), [setZoom]);

  // new file -> fit; stage resized (rotation) -> keep the zoom inside the new bounds
  useEffect(() => {
    setZoom(NO_ZOOM);
  }, [url, setZoom]);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !isVideo) return;
    const ro = new ResizeObserver(() => {
      if (zoomRef.current.s > 1) setZoom(clampZoom(zoomRef.current, box()));
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [isVideo, box, setZoom]);
  useEffect(() => {
    layoutCaption();
  }, [zoom, layoutCaption]);

  // iOS Safari: stop the page itself from pinch-zooming. Desktop: Ctrl + wheel / trackpad pinch zooms.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !isVideo) return;
    const stop = (ev: Event) => ev.preventDefault();
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      const r = stage.getBoundingClientRect();
      const m = { x: ev.clientX - r.left - r.width / 2, y: ev.clientY - r.top - r.height / 2 };
      const z = pinchZoom(zoomRef.current, m, m, Math.exp(-ev.deltaY * 0.01), box());
      setZoom(z.s < 1.02 ? NO_ZOOM : z);
    };
    stage.addEventListener('gesturestart', stop);
    stage.addEventListener('gesturechange', stop);
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stage.removeEventListener('gesturestart', stop);
      stage.removeEventListener('gesturechange', stop);
      stage.removeEventListener('wheel', onWheel);
    };
  }, [isVideo, box, setZoom]);

  useEffect(() => {
    if (!tapFlash) return;
    const id = window.setTimeout(() => setTapFlash(null), 600);
    return () => window.clearTimeout(id);
  }, [tapFlash]);

  useEffect(() => {
    if (!pipNote) return;
    const id = window.setTimeout(() => setPipNote(null), 12000);
    return () => window.clearTimeout(id);
  }, [pipNote]);

  // toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const toastChapter = toast && chapters.length ? chapters[chapterIndexAt(chapters, toast.at)] : undefined;
  const shownTime = scrub ?? offset + time;
  const hue = hashHue(title);
  const hidden = isVideo && !controlsVisible;
  hiddenRef.current = hidden;

  useEffect(() => {
    layoutCaption();
    const stage = stageRef.current;
    if (!stage || !isVideo) return;
    const ro = new ResizeObserver(() => layoutCaption());
    ro.observe(stage);
    if (controlsRef.current) ro.observe(controlsRef.current);
    const v = mediaRef.current;
    v?.addEventListener('loadedmetadata', layoutCaption);
    v?.addEventListener('resize', layoutCaption);
    return () => {
      ro.disconnect();
      v?.removeEventListener('loadedmetadata', layoutCaption);
      v?.removeEventListener('resize', layoutCaption);
    };
  }, [layoutCaption, isVideo, url, hidden]);

  return (
    <div
      ref={rootRef}
      className={`player ${isVideo ? 'is-video' : 'is-audio'} ${hidden ? 'chrome-hidden' : ''} ${readOpen ? 'reading' : ''}`}
      style={readOpen ? ({ '--read-w': `${split.w * 100}vw`, '--read-h': `${split.h * 100}dvh` } as React.CSSProperties) : undefined}
      onPointerMove={(e) => e.pointerType === 'mouse' && poke()}
      onPointerDownCapture={onPressAnywhere}
    >
      <header className="player-top">
        <button className="icon-btn" onClick={onClose} aria-label="Volver a la biblioteca">
          <Icon name="back" />
        </button>
        <div className="player-title">
          <h1 title={item.name}>{title}</h1>
          <span className="muted small">
            {playlist ? `Vídeo ${part.index + 1} de ${playlist.items.length} · ` : ''}
            {chapters.length ? `Capítulo ${chapterIdx + 1} de ${chapters.length}` : chapterSource === 'none' && url && duration > 0 ? 'Sin capítulos' : ''}
            {chapter ? ` · ${chapter.title}` : ''}
          </span>
        </div>
        {quiz && (
          <div className="quiz-menu-wrap">
            <button
              className={`icon-btn ${quizSettings.playback !== 'off' ? 'on' : ''}`}
              onClick={() => {
                setSpeedOpen(false);
                setQuizMenu((o) => !o);
              }}
              aria-label="Test"
              aria-expanded={quizMenu}
              title="Test"
            >
              <Icon name="quiz" />
            </button>
            {quizMenu && (
              <div className="popover quiz-menu" role="dialog" aria-label="Test">
                <button
                  className="btn primary"
                  onClick={() => {
                    setQuizMenu(false);
                    onStudy?.(quiz.quiz, quiz.warnings, item);
                  }}
                >
                  Estudiar ({quiz.quiz.items.length} preguntas)
                </button>
                <fieldset>
                  <legend className="muted small">Preguntas durante la reproducción</legend>
                  {(['off', 'end', 'checkpoints'] as PlaybackMode[]).map((m) => (
                    <label key={m}>
                      <input
                        type="radio"
                        name="quiz-mode"
                        checked={quizSettings.playback === m}
                        onChange={() => {
                          const s = { ...quizSettings, playback: m };
                          setQuizSettings(s);
                          void saveSettings(quiz.quiz.id, s);
                        }}
                      />
                      {MODE_LABEL[m]}
                    </label>
                  ))}
                </fieldset>
                <label>
                  <input
                    type="checkbox"
                    checked={quizSettings.mustAnswer}
                    onChange={(e) => {
                      const s = { ...quizSettings, mustAnswer: e.target.checked };
                      setQuizSettings(s);
                      void saveSettings(quiz.quiz.id, s);
                    }}
                  />
                  Hay que responder (sin botón Saltar)
                </label>
                {quizSettings.playback === 'checkpoints' && (
                  <p className="muted small">
                    {timing.delay > 0 ? `Se pregunta ${timing.delay} s después de cada punto de control` : 'Se pregunta en cada punto de control'}
                    {timing.sentenceEnd ? ', al acabar la frase' : ''}. Cámbialo en Ajustes.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <button className="icon-btn" onClick={() => setVr(true)} aria-label="Modo VR" title="Modo VR">
          <Icon name="vr" />
        </button>
      </header>

      <div
        className="stage"
        ref={stageRef}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={endPointer}
      >
        {isVideo ? (
          <video
            ref={mediaRef}
            src={url}
            className={zoomAnim ? 'zoom-anim' : undefined}
            style={zoom.s > 1 ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` } : undefined}
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => void onLoadedMetadata(e.currentTarget)}
            onTimeUpdate={() => bgActiveRef.current || onTimeUpdate()}
            onPlay={() => setPlaying(true)}
            onPause={() => {
              if (handingOffRef.current) return void save();
              if (onVideoPause()) return;
              setPlaying(false);
              save();
            }}
            onEnded={() => bgActiveRef.current || onMediaEnded()}
            onSeeked={() => {
              if (skipSeekSaveRef.current) skipSeekSaveRef.current = false;
              else save();
              syncPosition();
            }}
            onRateChange={(e) => {
              setRate(clampRate(e.currentTarget.playbackRate));
              syncPosition();
            }}
            onVolumeChange={(e) => {
              setVolume(e.currentTarget.volume);
              setMuted(e.currentTarget.muted);
            }}
            onDurationChange={(e) => readyRef.current && setDuration(e.currentTarget.duration)}
            onError={onMediaError}
          >
            {captionsUrl && <track ref={trackElRef} kind="captions" src={captionsUrl} srcLang="und" label="Subtítulos" />}
          </video>
        ) : null}
        {isVideo ? (
          url && <audio
            ref={bgAudioRef}
            src={url}
            preload="auto"
            hidden
            onLoadedMetadata={(e) => bgActiveRef.current && void onLoadedMetadata(e.currentTarget as unknown as MediaEl)}
            onTimeUpdate={() => bgActiveRef.current && onTimeUpdate()}
            onPlay={() => bgActiveRef.current && setPlaying(true)}
            onPause={() => {
              if (!bgActiveRef.current || handingOffRef.current) return;
              setPlaying(false);
              save();
            }}
            onEnded={() => {
              if (bgActiveRef.current) onMediaEnded();
            }}
            onSeeked={() => {
              if (!bgActiveRef.current) return;
              save();
              syncPosition();
            }}
            onRateChange={(e) => {
              if (!bgActiveRef.current) return;
              setRate(clampRate(e.currentTarget.playbackRate));
              syncPosition();
            }}
          />
        ) : (
          <>
            <audio
              ref={mediaRef as unknown as React.RefObject<HTMLAudioElement>}
              src={url}
              preload="metadata"
              onLoadedMetadata={(e) => void onLoadedMetadata(e.currentTarget as unknown as MediaEl)}
              onTimeUpdate={onTimeUpdate}
              onPlay={() => setPlaying(true)}
              onPause={() => {
                setPlaying(false);
                save();
              }}
              onEnded={onMediaEnded}
              onSeeked={() => {
                if (skipSeekSaveRef.current) skipSeekSaveRef.current = false;
                else save();
                syncPosition();
              }}
              onRateChange={(e) => {
                setRate(clampRate(e.currentTarget.playbackRate));
                syncPosition();
              }}
              onVolumeChange={(e) => {
                setVolume(e.currentTarget.volume);
                setMuted(e.currentTarget.muted);
              }}
              onDurationChange={(e) => readyRef.current && setDuration(e.currentTarget.duration)}
              onError={onMediaError}
            />
            <div className="cover-wrap">
              <div
                className="cover"
                style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 24%), hsl(${(hue + 40) % 360} 50% 10%))` }}
              >
                <div className="cover-title">{title}</div>
                <div className="cover-chapter">{chapter?.title ?? (chapterSource === 'none' && url && duration > 0 ? 'Sin capítulos' : '')}</div>
              </div>
              {cues.length > 0 && captionsOn && (
                <p className="transcript" aria-live="polite">
                  {activeCue || ' '}
                </p>
              )}
            </div>
          </>
        )}
        {isVideo && captionsOn && videoCaption && captionBox && !prompt && (
          <div
            className="video-caption"
            style={{ left: captionBox.left, width: captionBox.width, bottom: captionBox.bottom, fontSize: captionBox.font }}
            aria-live="polite"
          >
            <span>{videoCaption}</span>
          </div>
        )}
        {isVideo && zoom.s > 1.001 && (zoomGesture || !hidden) && (
          <button className="zoom-pill" onClick={resetZoom} aria-label="Quitar zoom">
            {zoom.s.toFixed(1).replace('.', ',')}× · Ajustar
          </button>
        )}
        {isVideo && url && !error && (
          <div className="centre-controls">
            <button onClick={() => (skip(-10), poke())} aria-label="Atrás 10 segundos">
              <Skip10 />
            </button>
            <button className="centre-play" onClick={() => (togglePlay(), poke())} aria-label={playing ? 'Pausa' : 'Reproducir'}>
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <button onClick={() => (skip(10), poke())} aria-label="Adelante 10 segundos">
              <Skip10 forward />
            </button>
          </div>
        )}
        {tapFlash && (
          <div key={tapFlash.n} className={`tap-flash ${tapFlash.zone === 0 ? 'left' : 'right'}`} aria-hidden="true">
            {tapFlash.zone === 0 ? '−10 s' : '+10 s'}
          </div>
        )}
        {error && (
          <div className="error-box" role="alert">
            <p>{error}</p>
            <button className="btn" onClick={onClose}>
              Volver
            </button>
          </div>
        )}
      </div>

      {pipNote && (
        <div className="toast" role="status">
          <span>{pipNote}</span>
          <button className="icon-btn" aria-label="Cerrar aviso" onClick={() => setPipNote(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {!pipNote && toast && (
        <div className="toast" role="status">
          <span>
            Seguimos en {formatTime(offset + toast.at)}
            {toastChapter ? ` — ${toastChapter.title}` : ''}
          </span>
          <button
            className="btn"
            onClick={() => {
              seekBar(0);
              setToast(null);
            }}
          >
            Empezar de nuevo
          </button>
          <button className="icon-btn" aria-label="Cerrar aviso" onClick={() => setToast(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}

      {missed.length > 0 && !prompt && (
        <div className="toast quiz-missed" role="status">
          <span>
            {missed.length} pregunta{missed.length > 1 ? 's' : ''} salieron con la pantalla apagada.
          </span>
          <button
            className="btn"
            onClick={() => {
              mediaRef.current?.pause();
              setPrompt({ items: missed, pos: 0, reason: 'missed' });
              setMissed([]);
            }}
          >
            Responder ahora
          </button>
          <button className="icon-btn" aria-label="Cerrar aviso" onClick={() => setMissed([])}>
            <Icon name="close" />
          </button>
        </div>
      )}

      {prompt && quiz && (
        <QuizOverlay
          quiz={quiz.quiz}
          prompt={prompt}
          mustAnswer={quizSettings.mustAnswer}
          progress={quizProgressRef.current}
          onProgress={(p) => quizProgressRef.current.set(p.key, p)}
          onNext={() => setPrompt((pr) => (pr ? { ...pr, pos: pr.pos + 1 } : pr))}
          onRewind={(t) => {
            setPrompt(null);
            seekTo(t);
            prevTimeRef.current = t;
            void mediaRef.current?.play().catch(() => undefined);
          }}
          onDone={() => {
            setPrompt(null);
            promptRef.current = null;
            // the last questions of a video came at its very end: go on with the next one
            if (mediaRef.current?.ended) return onMediaEnded();
            void mediaRef.current?.play().catch(() => undefined);
          }}
        />
      )}

      <div className="controls" ref={controlsRef} onPointerDown={poke}>
        <div className="seek-row">
          <SeekBar
            current={offset + time}
            duration={barDuration}
            chapters={barChapters}
            sections={timeline?.starts}
            onSeek={seekBar}
            onScrub={setScrub}
          />
        </div>
        <div className="button-row">
          <div className="group">
            <button className="icon-btn" onClick={prevChapter} aria-label="Capítulo anterior" title="Capítulo anterior (Mayús+←)">
              <Icon name="prev" />
            </button>
            <button className="icon-btn" onClick={() => skip(-10)} aria-label="Atrás 10 segundos" title="Atrás 10 s (←)">
              <Icon name="back10" />
            </button>
            <button className="icon-btn play" onClick={togglePlay} aria-label={playing ? 'Pausa' : 'Reproducir'} title="Reproducir/pausa (Espacio)">
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <button className="icon-btn" onClick={() => skip(30)} aria-label="Adelante 30 segundos" title="Adelante 30 s">
              <Icon name="fwd30" />
            </button>
            <button className="icon-btn" onClick={nextChapter} aria-label="Capítulo siguiente" title="Capítulo siguiente (Mayús+→)">
              <Icon name="next" />
            </button>
          </div>
          <button
            className="time"
            onClick={() => setShowRemaining((s) => !s)}
            aria-label={showRemaining ? 'Mostrando el tiempo restante; mostrar el transcurrido' : 'Mostrando el tiempo transcurrido; mostrar el restante'}
          >
            {showRemaining ? `−${formatTime(Math.max(0, barDuration - shownTime))}` : formatTime(shownTime)}
            <span className="muted"> / {formatTime(barDuration)}</span>
          </button>
          {chapters.length > 0 && (
            <span className="chapter-count muted small">
              {playlist ? `Vídeo ${part.index + 1}/${playlist.items.length} · ` : ''}Cap. {chapterIdx + 1}/{chapters.length}
            </span>
          )}
          <div className="spacer" />
          <div className="group">
            <div className="speed-wrap">
              <button
                className={`speed-btn ${rate !== 1 ? 'on' : ''}`}
                onClick={() => {
                  setQuizMenu(false);
                  setSpeedOpen((o) => !o);
                }}
                aria-label={`Velocidad ${rate.toFixed(1).replace('.', ',')}×`}
                aria-expanded={speedOpen}
                title="Velocidad ([ ] =)"
              >
                {rate.toFixed(1).replace('.', ',')}×
              </button>
              {speedOpen && (
                <div className="popover speed-pop" role="dialog" aria-label="Velocidad de reproducción">
                  <button className="icon-btn" onClick={() => setSpeed(rate - 0.1)} aria-label="Más lento">
                    −
                  </button>
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.1}
                    value={rate}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    aria-label="Velocidad"
                  />
                  <button className="icon-btn" onClick={() => setSpeed(rate + 0.1)} aria-label="Más rápido">
                    +
                  </button>
                  <span className="speed-value" aria-hidden="true">
                    {rate.toFixed(1).replace('.', ',')}×
                  </span>
                  <button className="btn" onClick={() => setSpeed(1)} aria-label="Velocidad normal">
                    Normal
                  </button>
                </div>
              )}
            </div>
            {!ios && (
              <div className="volume">
                <button className="icon-btn" onClick={toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'} title="Silenciar (M)">
                  <Icon name={muted || volume === 0 ? 'mute' : 'volume'} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                  aria-label="Volumen"
                />
              </div>
            )}
            {(cues.length > 0 || hasTextTrack) && (
              <button
                className={`icon-btn ${captionsOn ? 'on' : ''}`}
                onClick={() => setCaptionsOn((c) => !c)}
                aria-pressed={captionsOn}
                aria-label="Subtítulos"
                title="Subtítulos"
              >
                <Icon name="captions" />
              </button>
            )}
            <button className={`icon-btn ${panel ? 'on' : ''}`} onClick={() => setPanel((p) => !p)} aria-label="Capítulos" title="Capítulos (C)">
              <Icon name="chapters" />
            </button>
            {item.getPdf && (
              <button
                className={`icon-btn ${readOpen ? 'on' : ''}`}
                onClick={toggleReading}
                aria-pressed={readOpen}
                aria-label="Leer a la vez"
                title="Leer a la vez: muestra el texto (T)"
              >
                <Icon name="read" />
              </button>
            )}
            {isVideo && pipSupported() && (
              <button
                className={`icon-btn ${pip ? 'on' : ''}`}
                onClick={() => void togglePip()}
                aria-pressed={pip}
                aria-label="Imagen en imagen"
                title="Imagen en imagen (minirreproductor)"
              >
                <Icon name="pip" />
              </button>
            )}
            {isVideo && (
              <button className="icon-btn" onClick={toggleFullscreen} aria-label="Pantalla completa" title="Pantalla completa (F)">
                <Icon name={fullscreen ? 'fullscreenExit' : 'fullscreen'} />
              </button>
            )}
          </div>
        </div>
      </div>

      {readOpen && item.getPdf && (
        <div className="reader-wrap">
          <div
            className="reader-split"
            role="separator"
            aria-label="Arrastra para cambiar el tamaño del panel de texto"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              e.stopPropagation();
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const r = rootRef.current?.getBoundingClientRect();
              if (!r) return;
              const clamp = (v: number) => Math.min(0.8, Math.max(0.2, v));
              if (window.matchMedia(STACKED).matches) setSplit((s) => ({ ...s, h: clamp((r.bottom - e.clientY) / r.height) }));
              else setSplit((s) => ({ ...s, w: clamp((r.right - e.clientX) / r.width) }));
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              localStorage.setItem('readSplitW', String(split.w));
              localStorage.setItem('readSplitH', String(split.h));
            }}
          />
          <ReadAlong key={item.id} getPdf={item.getPdf} docKey={item.id} chapterTitles={chapterTitles} chapterIdx={chapterIdx} onClose={toggleReading} />
        </div>
      )}

      <ChaptersPanel
        open={panel}
        chapters={barChapters}
        current={barIdx}
        sourceLabel={playlist ? `${playlist.items.length} vídeos` : SOURCE_LABEL[chapterSource]}
        sections={timeline && playlist ? timeline.firstChapter.map((first, i) => ({ first, title: displayTitle(playlist.items[i].name) })) : undefined}
        onPick={(i) => {
          playChapter(i);
          if (window.matchMedia('(max-width: 700px)').matches) setPanel(false);
        }}
        onClose={() => setPanel(false)}
        onVR={() => {
          setPanel(false);
          setVr(true);
        }}
      />

      {vr && (
        <VRHost
          media={mediaRef.current}
          isVideo={isVideo}
          title={title}
          getState={() => {
            const el = mediaRef.current;
            const t = el?.currentTime ?? 0;
            const d = el?.duration ?? 0;
            const i = chapterIndexAt(chaptersRef.current, t);
            const cue = cues.find((q) => q.start <= t && t < q.end);
            let caption = cue ? cueText(cue.text) : '';
            if (!cues.length && chosenTrackRef.current?.activeCues) {
              // embedded subtitle track (no sidecar): read its active cues
              caption = Array.from(chosenTrackRef.current.activeCues)
                .map((c) => cueText((c as VTTCue).text ?? ''))
                .join('\n');
            }
            return {
              playing: !!el && !el.paused,
              progress: d > 0 ? t / d : 0,
              chapterTitle: chaptersRef.current[i]?.title ?? '',
              caption: captionsOn ? caption : '',
            };
          }}
          actions={{ togglePlay, prevChapter, nextChapter }}
          onExit={() => setVr(false)}
        />
      )}
    </div>
  );
}
