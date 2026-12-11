/**
 * Shorts: a vertical feed of 30–60 s clips cut from the kept packs (at sentence ends, by chapter), with a quiz card
 * after every few clips and an end card after each round (no endless scrolling: "Another round" is a choice).
 * One <video> element plays every card (so iOS lets it play after the first tap); it sits over the active card.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { listImported, importedToMedia, isDocItem, type ImportedItem } from '../lib/importStore';
import { baseOf, type MediaItem } from '../lib/media';
import { parseVtt, cueText, vttToChapters, type Chapter, type Cue } from '../lib/chapters';
import { parseQuiz } from '../lib/quiz/parse';
import { loadProgress, recordAnswer } from '../lib/quiz/store';
import type { Grade, ItemProgress, QuizItem } from '../lib/quiz/types';
import { kvGet, kvSet } from '../lib/idb';
import { addPackTime, flushPackTime, loadPackTimes, packOfFolder } from '../lib/packTime';
import { buildRound, makeClips, type Card, type Clip, type PackSource } from '../lib/shorts';
import { feedKey, loadShortsSettings, onSettingsChange, PRIORITY_WEIGHT } from '../lib/settings';
import { displayTitle } from '../lib/cover';
import { formatTime } from '../lib/chapterNav';
import { Icon } from './Icons';
import { QuizCard } from './QuizCard';

interface Props {
  visible: boolean;
  onOpen: (item: MediaItem, startAt: number) => void;
  onHome: () => void;
}

interface Source extends PackSource {
  media: MediaItem;
  cues: Cue[];
  chapters: Chapter[];
}

type FeedCard = Card & { round: number; idx: number };

const SEEN_KV = 'shortsSeen';

/**
 * One round with the Settings tab's choices: packs and chapters left out, clip length (30–60 s or a whole chapter),
 * title page skipped, priority per pack, round size, quiz frequency.
 */
function roundFrom(all: Source[], seen: Record<string, number>, prog: Map<string, ItemProgress>, round: number) {
  const st = loadShortsSettings();
  const out = new Set(st.excluded);
  const srcs = all
    .filter((s) => !out.has(s.pack))
    .map((s) => {
      const noCh = new Set(st.excludedChapters[s.pack] ?? []);
      const clips = makeClips(`${s.media.name}|${s.media.size}`, s.cues, s.chapters, {
        wholeChapter: st.length === 'chapter',
        skipIntro: st.skipIntro,
      }).filter((c) => !noCh.has(c.chapterTitle));
      return { ...s, clips, weight: PRIORITY_WEIGHT[st.priority[s.pack] ?? 'normal'] };
    });
  return buildRound(srcs, seen, prog, round, { clips: st.clips, quizEvery: st.quizEvery, quizCount: st.quizCount });
}

/** Changes whenever a kept item is added, removed or gets new sidecars (Update). */
function keptSignature(all: ImportedItem[]): string {
  return all
    .map((i) => `${i.id}:${i.files.map((f) => `${f.role}${f.size}`).join(',')}`)
    .sort()
    .join('|');
}

export function Shorts({ visible, onOpen, onHome }: Props) {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [cards, setCards] = useState<FeedCard[]>([]);
  const [active, setActive] = useState(0);
  const [scrolling, setScrolling] = useState(false);
  const [time, setTime] = useState(0);
  const [paused, setPaused] = useState(true);
  const [ended, setEnded] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [progress, setProgress] = useState<Map<string, ItemProgress>>(new Map());
  /** Per round: clips watched, quiz answers right / asked. */
  const [stats, setStats] = useState<Record<number, { clips: Set<string>; right: number; asked: number }>>({});

  const rootRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const seenRef = useRef<Record<string, number>>({});
  const urls = useRef(new Map<string, string>());
  const loadedKey = useRef<string>('');
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Card to scroll to once it has been rendered (after "Another round"). */
  const scrollTo = useRef<number | null>(null);
  /** The Shorts settings the feed was built with: rebuilt from round 1 when they change. */
  const builtWith = useRef('');
  /** What was kept when the feed was loaded (ids + files): reloaded when a pack is kept, updated or deleted. */
  const keptWith = useRef('');

  // ------------------------------------------------------------------ load the kept packs
  const load = useCallback(async () => {
    const all = await listImported();
    keptWith.current = keptSignature(all);
    const kept = all.filter((i) => !isDocItem(i)).map(importedToMedia);
    // one file per base name and pack: the video if there is one (the audio is the same narration)
    const chosen = new Map<string, MediaItem>();
    for (const m of kept) {
      const k = `${packOfFolder(m.folder)}|${baseOf(m.name).toLowerCase()}`;
      const prev = chosen.get(k);
      if (!prev || (prev.kind !== 'video' && m.kind === 'video')) chosen.set(k, m);
    }
    const times = await loadPackTimes();
    const out: Source[] = [];
    const prog = new Map<string, ItemProgress>();
    for (const m of chosen.values()) {
      if (!m.getCaptionsVtt) continue;
      try {
        const cues = parseVtt(await (await m.getCaptionsVtt()).text()).map((c) => ({ ...c, text: cueText(c.text).replace(/\s+/g, ' ').trim() }));
        const chapters = m.getChaptersVtt ? vttToChapters(await (await m.getChaptersVtt()).text()) : [];
        let quizId: string | undefined;
        let items: QuizItem[] = [];
        if (m.getQuizJson) {
          const q = parseQuiz(await (await m.getQuizJson()).text()).quiz;
          if (q) {
            quizId = q.id;
            items = q.items;
            for (const [k, v] of await loadProgress(q.id)) prog.set(k, v);
          }
        }
        const pack = packOfFolder(m.folder);
        out.push({ pack, time: times[pack] ?? 0, clips: [], quizId, items, media: m, cues, chapters });
      } catch {
        /* unreadable file: skip it */
      }
    }
    seenRef.current = (await kvGet<Record<string, number>>(SEEN_KV).catch(() => undefined)) ?? {};
    setProgress(prog);
    setSources(out);
    builtWith.current = feedKey(loadShortsSettings());
    const first = roundFrom(out, seenRef.current, prog, 1);
    setCards(first.map((c, idx) => ({ ...c, round: 1, idx })));
    setActive(0);
    feedRef.current?.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (sources === null) {
      void load();
      return;
    }
    let cancelled = false;
    void listImported().then((all) => {
      // packs kept, updated or deleted since the feed was built (Home, Online packs): load them again
      if (!cancelled && keptSignature(all) !== keptWith.current) void load();
    });
    if (builtWith.current !== feedKey(loadShortsSettings())) {
      // settings changed while away: start a fresh feed with them
      builtWith.current = feedKey(loadShortsSettings());
      setStats({});
      setCards(roundFrom(sources, seenRef.current, progress, 1).map((c, idx) => ({ ...c, round: 1, idx })));
      setActive(0);
      feedRef.current?.scrollTo({ top: 0 });
    }
    return () => {
      cancelled = true;
    };
  }, [visible, sources, load, progress]);

  const sourceOf = useMemo(() => {
    const m = new Map<string, Source>();
    for (const s of sources ?? []) m.set(`${s.media.name}|${s.media.size}`, s);
    return m;
  }, [sources]);
  const byQuiz = useMemo(() => new Map((sources ?? []).filter((s) => s.quizId).map((s) => [s.quizId!, s])), [sources]);

  const card = cards[active] as FeedCard | undefined;
  const clip = card?.kind === 'clip' ? card.clip : null;
  const clipSrc = clip ? sourceOf.get(clip.mediaKey) : undefined;

  // ------------------------------------------------------------------ which card is showing
  const onScroll = () => {
    setScrolling(true);
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => {
      const f = feedRef.current;
      if (!f) return;
      setActive(Math.max(0, Math.min(cards.length - 1, Math.round(f.scrollTop / f.clientHeight))));
      setScrolling(false);
    }, 90);
  };
  const go = (d: number) => {
    const f = feedRef.current;
    if (f) f.scrollTo({ top: (active + d) * f.clientHeight, behavior: 'smooth' });
  };

  // the shared video sits over the active card's media box
  const place = useCallback(() => {
    const box = feedRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"] .short-media`);
    const root = rootRef.current;
    if (!box || !root) return setRect(null);
    const a = box.getBoundingClientRect();
    const b = root.getBoundingClientRect();
    setRect({ top: a.top - b.top, left: a.left - b.left, width: a.width, height: a.height });
  }, [active]);
  useLayoutEffect(() => {
    if (!scrolling) place();
  }, [place, scrolling, cards, visible]);
  useEffect(() => {
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [place]);

  // ------------------------------------------------------------------ playback of the active clip
  const play = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().then(
      () => setNeedTap(false),
      (e: unknown) => {
        if ((e as { name?: string })?.name === 'NotAllowedError') setNeedTap(true);
      },
    );
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    setEnded(false);
    if (!visible || !clip || !clipSrc) {
      v.pause();
      return;
    }
    let cancelled = false;
    void (async () => {
      const key = clip.mediaKey;
      if (loadedKey.current !== key) {
        let url = urls.current.get(key);
        if (!url) {
          const f = await clipSrc.media.getFile();
          if (cancelled) return;
          url = URL.createObjectURL(f);
          urls.current.set(key, url);
        }
        loadedKey.current = key;
        v.src = url;
        await new Promise<void>((res) => {
          const done = () => (v.removeEventListener('loadedmetadata', done), res());
          v.addEventListener('loadedmetadata', done);
        });
        if (cancelled) return;
      }
      v.currentTime = clip.start;
      setTime(clip.start);
      play();
    })();
    return () => {
      cancelled = true;
    };
  }, [clip, clipSrc, visible, play]);

  // leaving Shorts: stop and free the files
  useEffect(() => {
    const u = urls.current;
    return () => {
      videoRef.current?.pause();
      flushPackTime();
      for (const url of u.values()) URL.revokeObjectURL(url);
    };
  }, []);

  const markSeen = useCallback(
    (c: Clip, round: number) => {
      if (seenRef.current[c.key] && stats[round]?.clips.has(c.key)) return;
      seenRef.current = { ...seenRef.current, [c.key]: Date.now() };
      void kvSet(SEEN_KV, seenRef.current).catch(() => undefined);
      setStats((s) => {
        const r = s[round] ?? { clips: new Set<string>(), right: 0, asked: 0 };
        return { ...s, [round]: { ...r, clips: new Set(r.clips).add(c.key) } };
      });
    },
    [stats],
  );

  const onTime = () => {
    const v = videoRef.current;
    if (!v || !clip || !card) return;
    const t = v.currentTime;
    setTime(t);
    // a whole chapter counts as seen at half way; a short clip after 8 s
    const len = clip.end - clip.start;
    if (t - clip.start >= (len > 120 ? len / 2 : Math.min(8, len / 2))) markSeen(clip, card.round);
    if (t >= clip.end - 0.05) {
      v.pause();
      setEnded(true);
    }
  };

  // time spent counts for the pack, like the player
  useEffect(() => {
    if (paused || !clipSrc) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      void addPackTime(clipSrc.media.folder, Math.min(2, (now - last) / 1000));
      last = now;
    }, 1000);
    return () => clearInterval(id);
  }, [paused, clipSrc]);

  const toggle = () => {
    const v = videoRef.current;
    if (!v || !clip) return;
    if (ended) {
      v.currentTime = clip.start;
      setEnded(false);
      play();
    } else if (v.paused) play();
    else v.pause();
  };

  /** Jump inside the active clip (progress bar, ±10 s buttons, ←/→ keys). */
  const seekTo = (t: number) => {
    const v = videoRef.current;
    if (!v || !clip) return;
    const to = Math.max(clip.start, Math.min(clip.end - 0.25, t));
    v.currentTime = to;
    setTime(to);
    if (ended) {
      setEnded(false);
      play();
    }
  };
  const [scrub, setScrub] = useState<number | null>(null);
  const barFrac = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  const onBarDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!clip) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const f = barFrac(e);
    setScrub(f);
    seekTo(clip.start + f * (clip.end - clip.start));
  };
  const onBarMove = (e: React.PointerEvent<HTMLElement>) => {
    if (scrub === null || !clip) return;
    const f = barFrac(e);
    setScrub(f);
    seekTo(clip.start + f * (clip.end - clip.start));
  };
  const onBarUp = () => setScrub(null);

  // keyboard (PC): arrows / j k move, space plays / pauses, ←/→ 5 s back / forward
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (['ArrowDown', 'PageDown', 'j'].includes(e.key)) (e.preventDefault(), go(1));
      else if (['ArrowUp', 'PageUp', 'k'].includes(e.key)) (e.preventDefault(), go(-1));
      else if (e.key === ' ' && clip) (e.preventDefault(), toggle());
      else if (e.key === 'ArrowLeft' && clip) (e.preventDefault(), seekTo(time - 5));
      else if (e.key === 'ArrowRight' && clip) (e.preventDefault(), seekTo(time + 5));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ------------------------------------------------------------------ quiz answers and more rounds
  const answer = async (c: FeedCard & { kind: 'quiz' }, grade: Grade) => {
    const k = `${c.quizId}|${c.item.id}`;
    const p = await recordAnswer(c.quizId, c.item.id, grade, progress.get(k));
    setProgress((m) => new Map(m).set(k, p));
    setStats((s) => {
      const r = s[c.round] ?? { clips: new Set<string>(), right: 0, asked: 0 };
      return { ...s, [c.round]: { ...r, asked: r.asked + 1, right: r.right + (grade === 'again' ? 0 : 1) } };
    });
  };

  const anotherRound = (round: number) => {
    if (!sources) return;
    const next = roundFrom(sources, seenRef.current, progress, round + 1).map((c, i) => ({ ...c, round: round + 1, idx: cards.length + i }));
    scrollTo.current = cards.length;
    setCards((cs) => [...cs, ...next]);
  };

  useEffect(() => {
    const f = feedRef.current;
    if (scrollTo.current === null || !f) return;
    f.scrollTo({ top: scrollTo.current * f.clientHeight, behavior: 'smooth' });
    scrollTo.current = null;
  }, [cards]);

  /** Where subtitles go (Ajustes). An audio short has no picture: its subtitles stay below unless they're off. */
  const [capPlace, setCapPlace] = useState(() => loadShortsSettings().captions);
  useEffect(() => onSettingsChange(() => setCapPlace(loadShortsSettings().captions)), []);
  const onPicture = clipSrc?.media.kind === 'video';
  const capBelow = capPlace === 'below' || capPlace === 'both' || (capPlace === 'video' && !onPicture);
  const capOnVideo = onPicture && (capPlace === 'video' || capPlace === 'both');

  // The app draws the subtitles itself: subtitle tracks inside the MP4 stay off (iPhone shows them on the picture otherwise).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const off = () => {
      for (const t of Array.from(v.textTracks)) if (t.mode !== 'disabled') t.mode = 'disabled';
    };
    off();
    v.textTracks.addEventListener('addtrack', off);
    v.textTracks.addEventListener('change', off);
    v.addEventListener('loadedmetadata', off);
    return () => {
      v.textTracks.removeEventListener('addtrack', off);
      v.textTracks.removeEventListener('change', off);
      v.removeEventListener('loadedmetadata', off);
    };
  }, []);

  const caption = clipSrc ? clipSrc.cues.find((c) => time >= c.start && time < c.end)?.text ?? '' : '';
  const roundClips = (round: number) => cards.filter((c) => c.round === round && c.kind === 'clip').length;

  // ------------------------------------------------------------------ render
  if (!visible && sources === null) return null;
  return (
    <div className="shorts" ref={rootRef} hidden={!visible}>
      {sources === null ? (
        <div className="shorts-empty">Preparando los shorts…</div>
      ) : cards.length === 0 ? (
        <div className="shorts-empty">
          <div>
            <p>Todavía no hay shorts.</p>
            <p className="small">Los shorts se hacen con los packs guardados en la app que tienen subtítulos. Guarda un pack (Inicio → En línea → Guardar en la app) y vuelve, o mira en Ajustes qué packs entran en los shorts.</p>
          </div>
        </div>
      ) : (
        <div className="shorts-feed" ref={feedRef} onScroll={onScroll}>
          {cards.map((c, i) => {
            const key = `${c.round}-${c.idx}`;
            if (c.kind === 'clip') {
              const s = sourceOf.get(c.clip.mediaKey)!;
              const isActive = i === active;
              const pos = isActive ? Math.max(0, Math.min(1, (time - c.clip.start) / (c.clip.end - c.clip.start))) : 0;
              const nInRound = cards.slice(0, i + 1).filter((x) => x.round === c.round && x.kind === 'clip').length;
              return (
                <section key={key} data-idx={i} className="short" onClick={isActive ? toggle : undefined}>
                  <div className="short-head">
                    <div className="short-pack">
                      {displayTitle(s.media.name)} · {nInRound}/{roundClips(c.round)}
                    </div>
                    <div className="short-chapter">{c.clip.chapterTitle || `Parte ${c.clip.n}`}</div>
                  </div>
                  <div className={`short-media ${s.media.kind === 'video' ? '' : 'audio-only'}`}>
                    {s.media.kind !== 'video' && <Icon name="audio" size={56} />}
                    {(!isActive || scrolling) && s.media.kind === 'video' && <div className="short-wait">{formatTime(c.clip.start)}</div>}
                  </div>
                  <div className="short-caption">{isActive && capBelow ? caption : ''}</div>
                  {isActive && (needTap || (paused && !ended)) && (
                    <div className="short-hint">{needTap ? 'Toca para reproducir' : 'En pausa · toca para reproducir'}</div>
                  )}
                  {isActive && ended && <div className="short-hint">Desliza hacia arriba para el siguiente · toca para volver a verlo</div>}
                  <div className="short-actions" onClick={(e) => e.stopPropagation()}>
                    {isActive && (
                      <>
                        <button className="btn small-btn" aria-label="Retroceder 10 segundos" onClick={() => seekTo(time - 10)}>
                          −10 s
                        </button>
                        <button className="btn small-btn" aria-label="Avanzar 10 segundos" onClick={() => seekTo(time + 10)}>
                          +10 s
                        </button>
                      </>
                    )}
                    <button
                      className="btn small-btn"
                      onClick={() => {
                        videoRef.current?.pause();
                        onOpen(s.media, isActive ? Math.max(c.clip.start, time) : c.clip.start);
                      }}
                    >
                      <Icon name="play" size={16} /> Ver desde aquí
                    </button>
                  </div>
                  <div
                    className={`short-seek ${isActive && scrub !== null ? 'on' : ''}`}
                    role="slider"
                    aria-label="Posición en el short"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(c.clip.end - c.clip.start)}
                    aria-valuenow={Math.round(pos * (c.clip.end - c.clip.start))}
                    aria-valuetext={`${formatTime(pos * (c.clip.end - c.clip.start))} de ${formatTime(c.clip.end - c.clip.start)}`}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={isActive ? onBarDown : undefined}
                    onPointerMove={isActive ? onBarMove : undefined}
                    onPointerUp={isActive ? onBarUp : undefined}
                    onPointerCancel={isActive ? onBarUp : undefined}
                  >
                    {isActive && scrub !== null && (
                      <span className="short-seek-time">
                        {formatTime(pos * (c.clip.end - c.clip.start))} / {formatTime(c.clip.end - c.clip.start)}
                      </span>
                    )}
                    <div className="short-bar">
                      <span style={{ width: `${pos * 100}%` }} />
                      <i style={{ left: `${pos * 100}%` }} />
                    </div>
                  </div>
                </section>
              );
            }
            if (c.kind === 'quiz') {
              const s = byQuiz.get(c.quizId);
              const k = `${c.quizId}|${c.item.id}`;
              return (
                <section key={key} data-idx={i} className="short quiz-short">
                  <span className="short-tag">
                    Repaso rápido{c.of > 1 ? ` ${c.n}/${c.of}` : ''} · {s ? displayTitle(s.media.name) : ''}
                  </span>
                  {i === active ? (
                    <QuizCard
                      item={c.item}
                      progress={progress.get(k)}
                      onAnswered={(g) => void answer(c, g)}
                      footer={({ answered, right }) =>
                        answered && (
                          <div className="quiz-actions">
                            {!right && s && (
                              <button className="btn small-btn" onClick={() => onOpen(s.media, c.item.source.start)}>
                                <Icon name="play" size={16} /> Ver la parte que lo explica
                              </button>
                            )}
                            <button className="btn small-btn primary" onClick={() => go(1)}>
                              Siguiente
                            </button>
                          </div>
                        )
                      }
                    />
                  ) : (
                    <p className="muted">Una pregunta sobre lo que acabas de ver.</p>
                  )}
                </section>
              );
            }
            const st = stats[c.round];
            return (
              <section key={key} data-idx={i} className="short end-short">
                <span className="short-tag">Ronda {c.round} terminada</span>
                <div className="big">{st?.clips.size ?? 0}</div>
                <div>short{st?.clips.size === 1 ? '' : 's'} visto{st?.clips.size === 1 ? '' : 's'}</div>
                {st && st.asked > 0 && (
                  <div className="muted">
                    {st.right} de {st.asked} pregunta{st.asked === 1 ? '' : 's'} bien
                  </div>
                )}
                <p className="muted small">Eso es una ronda. Descansa un poco, o sigue si de verdad quieres.</p>
                <div className="actions">
                  <button className="btn" onClick={onHome}>
                    Volver a Inicio
                  </button>
                  <button className="btn primary" onClick={() => anotherRound(c.round)}>
                    Otra ronda
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
      <video
        ref={videoRef}
        className="shorts-video"
        playsInline
        preload="metadata"
        onTimeUpdate={onTime}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onClick={toggle}
        style={
          rect && clip && !scrolling && visible
            ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height, visibility: clipSrc?.media.kind === 'video' ? 'visible' : 'hidden' }
            : { visibility: 'hidden', top: 0, left: 0, width: 1, height: 1 }
        }
      />
      {rect && clip && !scrolling && visible && capOnVideo && caption && (
        <div className="short-video-caption" style={{ left: rect.left + 8, width: rect.width - 16, top: rect.top + rect.height * 0.94, fontSize: Math.max(13, Math.min(26, rect.height * 0.06)) }}>
          <span>{caption}</span>
        </div>
      )}
      {rect && clip && !scrolling && paused && !ended && !needTap && clipSrc?.media.kind === 'video' && (
        <div className="short-paused" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height, position: 'absolute' }}>
          <Icon name="play" />
        </div>
      )}
    </div>
  );
}
