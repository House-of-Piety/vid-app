/** When to ask questions during playback (docs/QUIZ.md §5). Pure. */
import { chapterEnds, checkpointOf } from './parse';
import type { QuizChapter, QuizItem } from './types';

/** Largest jump between two timeupdates that still counts as normal playback (seeks don't trigger). */
export const MAX_PLAY_STEP = 2;
/** An item answered this recently isn't asked again during playback. */
export const RECENT_MS = 12 * 3600_000;

export const isPlayStep = (prev: number, cur: number) => cur > prev && cur - prev < MAX_PLAY_STEP;

/**
 * The items asked during playback in Checkpoints mode: the ones the file marks with a `checkpoint`; the rest are for
 * Study and End of chapter. A file that marks none falls back to all of them (asked after their `source`).
 */
export function checkpointItems(items: QuizItem[]): QuizItem[] {
  const marked = items.filter((it) => it.checkpoint !== undefined);
  return marked.length ? marked : items;
}

/** Items whose ask time lies in (prev, cur]. `at` gives an item's ask time (default: its checkpoint). */
export function crossedCheckpoints(prev: number, cur: number, items: QuizItem[], at: (it: QuizItem) => number = checkpointOf): QuizItem[] {
  if (!isPlayStep(prev, cur)) return [];
  return items.filter((it) => {
    const t = at(it);
    return prev < t && t <= cur;
  });
}

/** Chapter index (QuizChapter.index) whose end lies in (prev, cur], or null. */
export function crossedChapterEnd(prev: number, cur: number, chapters: QuizChapter[], duration: number): number | null {
  if (!isPlayStep(prev, cur)) return null;
  // the last chapter "ends" slightly before the media does, so 'ended' playback still triggers it
  for (const c of chapterEnds(chapters, Math.max(0, duration - 0.6))) if (prev < c.end && c.end <= cur) return c.index;
  return null;
}

export const endsSentence = (text: string) => /[.!?…]["»”’)\]]*\s*$/.test(text.trim());

/**
 * When to ask each item in Checkpoints mode: the file's checkpoint + `delay` seconds, then (if `sentenceEnd`)
 * the end of the first caption cue from there that ends a sentence. Never past the end of the item's chapter
 * (nor the media), and never before the file's checkpoint.
 * `cues` are plain-text captions sorted or not; `duration` 0/NaN = unknown.
 */
export function askTimes(
  items: QuizItem[],
  opts: { delay: number; sentenceEnd: boolean; cues: { start: number; end: number; text: string }[]; chapters: QuizChapter[]; duration: number },
): Map<string, number> {
  const dur = Number.isFinite(opts.duration) && opts.duration > 0 ? opts.duration - 0.6 : Infinity;
  const ends = chapterEnds(opts.chapters, dur);
  const cues = [...opts.cues].sort((a, b) => a.end - b.end);
  const out = new Map<string, number>();
  for (const it of items) {
    const base = checkpointOf(it);
    // the chapter the checkpoint is in: the last one starting at or before it
    let cap = dur;
    for (let i = 0; i < opts.chapters.length; i++) if (opts.chapters[i].start <= base + 0.05) cap = Math.min(ends[i].end - 0.3, dur);
    let t = base + Math.max(0, opts.delay);
    if (opts.sentenceEnd && cues.length) {
      const c = cues.find((c) => c.end >= t - 0.05 && endsSentence(c.text));
      if (c) t = Math.max(t, c.end + 0.2);
    }
    out.set(it.id, Math.max(base, Math.min(t, cap)));
  }
  return out;
}
