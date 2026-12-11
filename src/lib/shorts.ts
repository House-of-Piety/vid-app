/**
 * Shorts: a finite vertical feed made from kept packs (pure logic, no React).
 * Clips are cut from the captions at sentence ends (30–60 s, never across a chapter);
 * a round mixes clips from several packs (packs with the least time spent first, each pack continuing where it left off)
 * with a quiz card after every few clips, and ends with a summary card.
 */
import type { Cue } from './chapters/vtt';
import type { Chapter } from './chapters/types';
import type { ItemProgress, QuizItem } from './quiz/types';

export interface Clip {
  /** Stable id: media name|size|start (seconds, rounded). */
  key: string;
  mediaKey: string;
  start: number;
  end: number;
  chapter: number;
  chapterTitle: string;
  /** 1-based number of this clip within the media, and how many there are. */
  n: number;
  of: number;
}

export interface ClipOptions {
  min: number;
  max: number;
  /** A remainder shorter than this is joined to the clip before it. */
  minTail: number;
  /** One clip per chapter instead of 30–60 s clips. */
  wholeChapter: boolean;
  /** Leave out the title page: the opening block of narration up to the first pause (if it ends within INTRO_MAX s). */
  skipIntro: boolean;
}
const DEFAULTS: ClipOptions = { min: 30, max: 60, minTail: 15, wholeChapter: false, skipIntro: false };
/** The title page (title, course, list of sections, credits) is read without pauses; longer than this, it is content. */
export const INTRO_MAX = 45;
/** A gap between captions at least this long is a pause between paragraphs. */
const PAUSE = 0.3;

/** End of the title page: end of the first cue followed by a pause, if within INTRO_MAX s; else 0. */
export function introEnd(cues: Cue[]): number {
  const sorted = [...cues].filter((c) => c.end > c.start).sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].end > INTRO_MAX) return 0;
    if (sorted[i + 1].start - sorted[i].end >= PAUSE) return sorted[i].end;
  }
  return 0;
}

const endsSentence = (text: string) => /[.!?…]["»”’)\]]*\s*$/.test(text.trim());

/** Cut one media file into clips. `cues` are the captions; chapters may be empty (one chapter then). */
export function makeClips(mediaKey: string, cues: Cue[], chapters: Chapter[], opts: Partial<ClipOptions> = {}): Clip[] {
  const o = { ...DEFAULTS, ...opts };
  const skip = o.skipIntro ? introEnd(cues) : 0;
  const sorted = [...cues].filter((c) => c.end > c.start && c.start >= skip - 0.05).sort((a, b) => a.start - b.start);
  if (!sorted.length) return [];
  const chs = chapters.length ? [...chapters].sort((a, b) => a.start - b.start) : [{ start: 0, end: Infinity, title: '' }];
  const chapterAt = (t: number) => {
    let i = 0;
    for (let k = 0; k < chs.length; k++) if (chs[k].start <= t + 0.05) i = k;
    return i;
  };
  if (o.wholeChapter) {
    const whole: Omit<Clip, 'key' | 'n' | 'of'>[] = [];
    for (const c of sorted) {
      const ch = chapterAt(c.start);
      const last = whole[whole.length - 1];
      if (last && last.chapter === ch) last.end = c.end;
      else whole.push({ mediaKey, start: c.start, end: c.end, chapter: ch, chapterTitle: chs[ch].title });
    }
    // run to the chapter's end (pictures / music after the last line), when known
    for (const w of whole) {
      const e = chs[w.chapter].end;
      if (Number.isFinite(e) && e > w.end) w.end = e;
    }
    return whole.map((c, i) => ({ ...c, key: `${mediaKey}|ch${c.chapter}`, n: i + 1, of: whole.length }));
  }
  const out: Omit<Clip, 'key' | 'n' | 'of'>[] = [];
  let cur: { start: number; end: number; chapter: number; sentenceEnd: number | null } | null = null;
  const flush = () => {
    if (!cur) return;
    const prev = out[out.length - 1];
    if (cur.end - cur.start < o.minTail && prev && prev.chapter === cur.chapter) prev.end = cur.end;
    else out.push({ mediaKey, start: cur.start, end: cur.end, chapter: cur.chapter, chapterTitle: chs[cur.chapter].title });
    cur = null;
  };
  for (const c of sorted) {
    const ch = chapterAt(c.start);
    if (cur && ch !== cur.chapter) flush();
    if (!cur) cur = { start: c.start, end: c.end, chapter: ch, sentenceEnd: null };
    // cutting here would make the clip too long: cut at the last sentence end (or here)
    if (c.end - cur.start > o.max && c.start > cur.start) {
      const cutAt: number = cur.sentenceEnd ?? cur.end;
      const rest: { start: number; end: number } | null = cutAt < cur.end ? { start: cutAt, end: cur.end } : null;
      const keep = { ...cur, end: cutAt };
      cur = keep;
      flush();
      cur = rest ? { start: rest.start, end: c.end, chapter: ch, sentenceEnd: null } : { start: c.start, end: c.end, chapter: ch, sentenceEnd: null };
    } else cur.end = c.end;
    if (endsSentence(c.text)) {
      cur.sentenceEnd = c.end;
      if (cur.end - cur.start >= o.min) flush();
    }
  }
  flush();
  return out.map((c, i) => ({ ...c, key: `${mediaKey}|${Math.round(c.start)}`, n: i + 1, of: out.length }));
}

export interface PackSource {
  pack: string;
  /** Seconds spent in the pack (Home's counter). */
  time: number;
  clips: Clip[];
  quizId?: string;
  items: QuizItem[];
  /** Priority from Settings: multiplies how likely the pack is picked (default 1). */
  weight?: number;
}

export type Card =
  | { kind: 'clip'; pack: string; clip: Clip }
  /** `n` of `of`: its place among the questions of one quiz break. */
  | { kind: 'quiz'; pack: string; quizId: string; item: QuizItem; n: number; of: number }
  | { kind: 'end'; round: number };

export interface RoundOptions {
  clips: number;
  /** A quiz card after this many clips; 0 = none. */
  quizEvery: number;
  /** Questions asked at each quiz break (fewer if there aren't enough). */
  quizCount: number;
  now: number;
  rng: () => number;
}

/**
 * One round: `clips` clips and a quiz after every `quizEvery`, then the end card.
 * `seen` = clip key → when it was watched; `progress` = quiz progress by `${quizId}|${itemId}`.
 */
export function buildRound(
  sources: PackSource[],
  seen: Record<string, number>,
  progress: Map<string, ItemProgress>,
  round: number,
  opts: Partial<RoundOptions> = {},
): Card[] {
  const o: RoundOptions = { clips: 12, quizEvery: 4, quizCount: 1, now: Date.now(), rng: Math.random, ...opts };
  const usable = sources.filter((s) => s.clips.length);
  if (!usable.length) return [];
  const used = new Set<string>();
  const askedItems = new Set<string>();
  const cards: Card[] = [];
  const recent: { pack: string; clip: Clip }[] = [];
  let lastPack = '';

  /** The pack's next clip: the first unseen one in order, else the one seen longest ago. */
  const nextClip = (s: PackSource): Clip | null => {
    const left = s.clips.filter((c) => !used.has(c.key));
    if (!left.length) return null;
    return left.find((c) => !seen[c.key]) ?? [...left].sort((a, b) => seen[a.key] - seen[b.key])[0];
  };
  const pickPack = (): PackSource | null => {
    const cands = usable.filter((s) => nextClip(s));
    if (!cands.length) return null;
    const pool = cands.length > 1 ? cands.filter((s) => s.pack !== lastPack) : cands;
    // less time spent → more likely; packs with unseen clips first
    const w = (s: PackSource) => ((s.clips.some((c) => !seen[c.key] && !used.has(c.key)) ? 3 : 1) * (s.weight ?? 1)) / (1 + s.time / 1800);
    const total = pool.reduce((t, s) => t + w(s), 0);
    let r = o.rng() * total;
    for (const s of pool) if ((r -= w(s)) <= 0) return s;
    return pool[pool.length - 1];
  };
  const quizFor = (): Card | null => {
    const cand: { s: PackSource; it: QuizItem; score: number }[] = [];
    for (const s of usable) {
      if (!s.quizId) continue;
      // clips of this media file: watched in this round, and watched before
      const media = s.clips[0]?.mediaKey;
      const watched = recent.filter((r) => r.clip.mediaKey === media).map((r) => r.clip);
      const before = s.clips.filter((c) => seen[c.key]);
      for (const it of s.items) {
        const k = `${s.quizId}|${it.id}`;
        if (askedItems.has(k)) continue;
        const p = progress.get(k);
        const t = it.checkpoint ?? it.source.end;
        const inClip = (c: Clip) => (t >= c.start && t <= c.end + 1) || (it.source.end >= c.start && it.source.end <= c.end + 1);
        const justWatched = watched.some(inClip);
        // about something watched in an earlier round: fills a quiz break when the clips just watched have too few questions
        const seenBefore = !justWatched && before.some(inClip);
        const due = p && p.seen > 0 && p.due <= o.now;
        const recentlyRight = p && p.lastAnsweredAt > o.now - 12 * 3600_000 && p.lapses === 0 && p.box > 1;
        if (recentlyRight && !justWatched) continue;
        const score = (justWatched ? 4 : 0) + (due ? 3 : 0) + (seenBefore ? 1 : 0) + (p && p.lapses > 0 ? 1 : 0) + o.rng();
        if (justWatched || due || seenBefore) cand.push({ s, it, score });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    const best = cand[0];
    if (!best) return null;
    askedItems.add(`${best.s.quizId}|${best.it.id}`);
    return { kind: 'quiz', pack: best.s.pack, quizId: best.s.quizId!, item: best.it, n: 0, of: 0 };
  };

  let clipsAdded = 0;
  while (clipsAdded < o.clips) {
    const s = pickPack();
    if (!s) break;
    const clip = nextClip(s)!;
    used.add(clip.key);
    cards.push({ kind: 'clip', pack: s.pack, clip });
    recent.push({ pack: s.pack, clip });
    lastPack = s.pack;
    clipsAdded++;
    if (o.quizEvery > 0 && clipsAdded % o.quizEvery === 0) {
      const qs: Card[] = [];
      for (let k = 0; k < o.quizCount; k++) {
        const q = quizFor();
        if (!q) break;
        qs.push(q);
      }
      qs.forEach((q, k) => cards.push({ ...(q as Card & { kind: 'quiz' }), n: k + 1, of: qs.length }));
    }
  }
  cards.push({ kind: 'end', round });
  return cards;
}
