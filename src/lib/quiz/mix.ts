/**
 * What a Study round is made of (pure): which kinds of question, how many of each in a random round,
 * and the order — all mixed together, or one kind after another in the user's order.
 * Stored in localStorage `studyMix` (one setting for every quiz).
 */
import { kindOf } from './parse';
import { shuffle, weight, weightedSample, type Rng } from './session';
import type { ItemProgress, QuizItem, QuizKind } from './types';

export interface KindMix {
  kind: QuizKind;
  on: boolean;
  /** How many in a random round; 0 = all of them. */
  count: number;
}

export interface StudyMix {
  /** In the user's order (used when `order` is 'grouped'). */
  kinds: KindMix[];
  order: 'mixed' | 'grouped';
}

export const KIND_LABEL: Record<QuizKind, string> = {
  flashcard: 'Tarjetas',
  single: 'Test (una correcta)',
  tf: 'Verdadero o falso',
  multi: 'Varias correctas',
};

export const MIX_DEFAULTS: StudyMix = {
  kinds: [
    { kind: 'flashcard', on: true, count: 10 },
    { kind: 'single', on: true, count: 10 },
    { kind: 'tf', on: true, count: 5 },
    { kind: 'multi', on: true, count: 5 },
  ],
  order: 'mixed',
};

const KEY = 'studyMix';

export function loadMix(): StudyMix {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StudyMix | null;
    if (!v || !Array.isArray(v.kinds)) return structuredClone(MIX_DEFAULTS);
    // keep the saved order, drop unknown kinds, add kinds that are new since
    const kinds = v.kinds.filter((k) => k && k.kind in KIND_LABEL);
    for (const d of MIX_DEFAULTS.kinds) if (!kinds.some((k) => k.kind === d.kind)) kinds.push({ ...d });
    return { kinds, order: v.order === 'grouped' ? 'grouped' : 'mixed' };
  } catch {
    return structuredClone(MIX_DEFAULTS);
  }
}
export const saveMix = (m: StudyMix) => localStorage.setItem(KEY, JSON.stringify(m));

/** Items by kind. */
export function countKinds(items: QuizItem[]): Record<QuizKind, number> {
  const c: Record<QuizKind, number> = { flashcard: 0, single: 0, tf: 0, multi: 0 };
  for (const it of items) c[kindOf(it)]++;
  return c;
}

/** Size of a random round with this mix over `items`. */
export function randomRoundSize(items: QuizItem[], mix: StudyMix): number {
  const c = countKinds(items);
  return mix.kinds.reduce((t, k) => t + (k.on ? (k.count ? Math.min(k.count, c[k.kind]) : c[k.kind]) : 0), 0);
}

/** Put items in the mix's order: all shuffled together, or kind by kind (each kind shuffled). */
export function orderByMix(items: QuizItem[], mix: StudyMix, rng: Rng = Math.random): QuizItem[] {
  const on = new Set(mix.kinds.filter((k) => k.on).map((k) => k.kind));
  const kept = items.filter((it) => on.has(kindOf(it)));
  if (mix.order === 'mixed') return shuffle(kept, rng);
  return mix.kinds.filter((k) => k.on).flatMap((k) => shuffle(kept.filter((it) => kindOf(it) === k.kind), rng));
}

/**
 * A random round: for each kind that is on, `count` items (all when 0) drawn at random,
 * weighted toward due, new and often-missed ones; then ordered by the mix.
 */
export function randomRound(
  items: QuizItem[],
  mix: StudyMix,
  progress: Map<string, ItemProgress>,
  opts: { now: number; keyOf: (it: QuizItem) => string; rng?: Rng },
): QuizItem[] {
  const rng = opts.rng ?? Math.random;
  const picked: QuizItem[] = [];
  for (const k of mix.kinds) {
    if (!k.on) continue;
    const of = items.filter((it) => kindOf(it) === k.kind);
    picked.push(...weightedSample(of, k.count ? Math.min(k.count, of.length) : of.length, (it) => weight(progress.get(opts.keyOf(it)), opts.now), rng));
  }
  return orderByMix(picked, mix, rng);
}
