/** When to ask questions during playback (docs/QUIZ.md §5). Pure. */
import { chapterEnds, checkpointOf } from './parse';
import type { QuizChapter, QuizItem } from './types';

/** Largest jump between two timeupdates that still counts as normal playback (seeks don't trigger). */
export const MAX_PLAY_STEP = 2;
/** An item answered this recently isn't asked again during playback. */
export const RECENT_MS = 12 * 3600_000;

export const isPlayStep = (prev: number, cur: number) => cur > prev && cur - prev < MAX_PLAY_STEP;

/** Items whose checkpoint lies in (prev, cur]. */
export function crossedCheckpoints(prev: number, cur: number, items: QuizItem[]): QuizItem[] {
  if (!isPlayStep(prev, cur)) return [];
  return items.filter((it) => {
    const t = checkpointOf(it);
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
