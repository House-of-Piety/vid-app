/**
 * Which items a study round asks, and in what order (pure; the random source is injectable).
 * Every round draws a different random selection and order, weighted toward due and often-missed items,
 * and choice options are shuffled again each time they're shown.
 */
import { isDue } from './srs';
import type { ItemProgress, QuizItem } from './types';

export type Rng = () => number;

export type RoundKind = 'due' | 'all' | 'mixed';

export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Selection weight: due, new and often-missed items come up more often. */
export function weight(p: ItemProgress | undefined, now: number): number {
  if (!p || p.seen === 0) return 3;
  let w = isDue(p, now) ? 3 : 1;
  w += Math.min(3, p.lapses);
  w -= Math.min(0.8, (p.box - 1) * 0.2);
  return Math.max(0.2, w);
}

/** Weighted random sample without replacement, returned in random order. */
export function weightedSample<T>(items: T[], n: number, w: (t: T) => number, rng: Rng = Math.random): T[] {
  const left = items.slice();
  const ws = left.map(w);
  const out: T[] = [];
  while (out.length < n && left.length) {
    const total = ws.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    let i = 0;
    while (i < left.length - 1 && (r -= ws[i]) > 0) i++;
    out.push(left.splice(i, 1)[0]);
    ws.splice(i, 1);
  }
  return shuffle(out, rng);
}

export function buildRound(
  kind: RoundKind,
  items: QuizItem[],
  progress: Map<string, ItemProgress>,
  opts: { size: number; now: number; rng?: Rng; keyOf: (it: QuizItem) => string },
): QuizItem[] {
  const rng = opts.rng ?? Math.random;
  const p = (it: QuizItem) => progress.get(opts.keyOf(it));
  if (kind === 'due') return shuffle(items.filter((it) => isDue(p(it), opts.now)), rng);
  if (kind === 'all') return shuffle(items, rng);
  return weightedSample(items, Math.min(opts.size, items.length), (it) => weight(p(it), opts.now), rng);
}

/** Display order of a choice item's options (indexes into `choices`). */
export function choiceOrder(n: number, doShuffle: boolean, rng: Rng = Math.random): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  return doShuffle ? shuffle(idx, rng) : idx;
}
