/** Leitner spaced repetition, 5 boxes (docs/QUIZ.md §3). Pure. */
import type { Grade, ItemProgress } from './types';

export const DAY = 86_400_000;
/** Interval per box 1..5, in days. */
export const INTERVAL_DAYS = [0, 1, 3, 7, 21];

export const progressKey = (quizId: string, itemId: string) => `${quizId}|${itemId}`;

export function newProgress(key: string): ItemProgress {
  return { key, box: 1, lastReview: 0, due: 0, seen: 0, correct: 0, lapses: 0, lastAnsweredAt: 0 };
}

export function nextBox(box: number, grade: Grade): number {
  switch (grade) {
    case 'again':
      return 1;
    case 'hard':
      return box;
    case 'good':
      return Math.min(5, box + 1);
    case 'easy':
      return Math.min(5, box + 2);
  }
}

export function intervalMs(box: number): number {
  return INTERVAL_DAYS[Math.min(5, Math.max(1, box)) - 1] * DAY;
}

/** Days until next review if this grade is given now (for button labels). */
export function intervalLabel(box: number, grade: Grade): string {
  const d = INTERVAL_DAYS[nextBox(box, grade) - 1];
  return d === 0 ? 'ahora' : `${d} d`;
}

export function review(p: ItemProgress, grade: Grade, now: number): ItemProgress {
  const box = nextBox(p.box, grade);
  const right = grade !== 'again';
  return {
    ...p,
    box,
    lastReview: now,
    due: now + intervalMs(box),
    seen: p.seen + 1,
    correct: p.correct + (right ? 1 : 0),
    lapses: p.lapses + (right ? 0 : 1),
    lastAnsweredAt: now,
  };
}

/** New items (never seen) are due; others when `due` has passed. */
export const isDue = (p: ItemProgress | undefined, now: number) => !p || p.seen === 0 || p.due <= now;
