import { describe, expect, it } from 'vitest';
import { QuizError, chapterEnds, chapterGivesAway, checkpointOf, parseQuiz } from '../src/lib/quiz/parse';
import { DAY, isDue, newProgress, nextBox, review } from '../src/lib/quiz/srs';
import { buildRound, choiceOrder, shuffle, weightedSample } from '../src/lib/quiz/session';
import { checkpointItems, crossedChapterEnd, crossedCheckpoints, isPlayStep } from '../src/lib/quiz/trigger';
import type { ItemProgress, QuizItem } from '../src/lib/quiz/types';

const sample = {
  format: 'chapter-player-quiz',
  version: 1,
  id: 'q-1',
  title: 'Sample',
  lang: 'es',
  media: { name: 'Sample.mp4', duration: 300 },
  chapters: [
    { index: 2, title: 'Two', start: 120 },
    { index: 1, title: 'One', start: 0 },
  ],
  defaults: { playback: 'end', mustAnswer: true },
  items: [
    { id: 'c1-fc-1', type: 'flashcard', chapter: 1, source: { start: 10, end: 20 }, front: 'F', back: 'B' },
    { id: 'c1-mc-1', type: 'choice', chapter: 1, source: { start: 30, end: 40 }, checkpoint: 41, prompt: 'P', choices: ['a', 'b', 'c'], answer: 2 },
    { id: 'c2-tf-1', type: 'choice', chapter: 2, source: { start: 150, end: 160 }, prompt: 'T', choices: ['Verdadero', 'Falso'], answer: 1, shuffle: false },
    { id: 'c2-calc', type: 'calc', chapter: 2, source: { start: 170, end: 180 } },
    { id: 'c2-bad', type: 'choice', chapter: 2, source: { start: 1, end: 2 }, prompt: 'X', choices: ['a', 'b'], answer: 5 },
    { id: 'c1-fc-1', type: 'flashcard', chapter: 1, source: { start: 1, end: 2 }, front: 'dup', back: 'dup' },
  ],
};

/** Deterministic random source (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('quiz parser', () => {
  it('reads flashcards and choices, skips calc, bad and duplicate items with warnings', () => {
    const { quiz, warnings } = parseQuiz(JSON.stringify(sample));
    expect(quiz.items.map((i) => i.id)).toEqual(['c1-fc-1', 'c1-mc-1', 'c2-tf-1']);
    expect(warnings.length).toBe(3);
    expect(warnings.join(' ')).toMatch(/cálculo/);
    expect(quiz.defaults).toEqual({ playback: 'end', mustAnswer: true });
    expect(quiz.chapters.map((c) => c.index)).toEqual([1, 2]);
    const tf = quiz.items[2];
    expect(tf.type === 'choice' && tf.shuffle).toBe(false);
  });
  it('accepts a BOM and refuses other formats and newer versions', () => {
    expect(parseQuiz('﻿' + JSON.stringify(sample)).quiz.id).toBe('q-1');
    expect(() => parseQuiz('{')).toThrow(QuizError);
    expect(() => parseQuiz(JSON.stringify({ ...sample, format: 'x' }))).toThrow(QuizError);
    expect(() => parseQuiz(JSON.stringify({ ...sample, version: 2 }))).toThrow(/versión 2/);
    expect(() => parseQuiz(JSON.stringify({ ...sample, items: [] }))).toThrow(QuizError);
  });
  it('resolves item pictures from the images table or an inline data URI, never from a web address', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const items = [
      { id: 'i1', type: 'choice', chapter: 1, source: { start: 1, end: 2 }, prompt: '¿Qué es?', choices: ['a', 'b'], answer: 0, image: 'p1', imageAlt: 'Una silla' },
      { id: 'i2', type: 'flashcard', chapter: 1, source: { start: 1, end: 2 }, front: 'F', back: 'B', image: png },
      { id: 'i3', type: 'flashcard', chapter: 1, source: { start: 1, end: 2 }, front: 'F', back: 'B', image: 'https://example.com/x.png' },
      { id: 'i4', type: 'flashcard', chapter: 1, source: { start: 1, end: 2 }, front: 'F', back: 'B', image: 'missing' },
    ];
    const { quiz, warnings } = parseQuiz(JSON.stringify({ ...sample, images: { p1: png, bad: 'https://example.com/y.png' }, items }));
    expect(quiz.items.map((i) => i.image)).toEqual([png, png, undefined, undefined]);
    expect(quiz.items[0].imageAlt).toBe('Una silla');
    expect(warnings.filter((w) => /imagen/.test(w)).length).toBe(2);
  });
  it('hides a chapter title that names the right answer', () => {
    const it0 = { id: 'x', type: 'choice', chapter: 1, source: { start: 0, end: 1 }, prompt: '¿Movimiento?', choices: ['De Stijl', 'Bauhaus'], answer: 0, shuffle: true } as QuizItem;
    expect(chapterGivesAway(it0, 'De Stijl')).toBe(true);
    expect(chapterGivesAway(it0, 'La Bauhaus')).toBe(false);
    expect(chapterGivesAway({ ...it0, choices: ['Verdadero', 'Falso'] } as QuizItem, 'De Stijl')).toBe(false);
  });
  it('checkpoint defaults to source.end; chapter ends follow the next start', () => {
    const { quiz } = parseQuiz(JSON.stringify(sample));
    expect(checkpointOf(quiz.items[0])).toBe(20);
    expect(checkpointOf(quiz.items[1])).toBe(41);
    expect(chapterEnds(quiz.chapters, 300)).toEqual([
      { index: 1, end: 120 },
      { index: 2, end: 300 },
    ]);
  });
});

describe('Leitner', () => {
  it('moves between boxes', () => {
    expect(nextBox(3, 'again')).toBe(1);
    expect(nextBox(3, 'hard')).toBe(3);
    expect(nextBox(3, 'good')).toBe(4);
    expect(nextBox(4, 'easy')).toBe(5);
    expect(nextBox(5, 'good')).toBe(5);
  });
  it('schedules and counts', () => {
    const now = 1_000_000;
    const p = review(newProgress('q|a'), 'good', now);
    expect(p.box).toBe(2);
    expect(p.due).toBe(now + DAY);
    expect(isDue(p, now + DAY - 1)).toBe(false);
    expect(isDue(p, now + DAY)).toBe(true);
    const q = review(p, 'again', now + 2 * DAY);
    expect(q).toMatchObject({ box: 1, seen: 2, correct: 1, lapses: 1 });
    expect(isDue(undefined, now)).toBe(true);
  });
});

describe('study rounds', () => {
  const items = parseQuiz(JSON.stringify(sample)).quiz.items;
  const many: QuizItem[] = Array.from({ length: 40 }, (_, i) => ({ ...items[0], id: `x${i}` }));
  const keyOf = (it: QuizItem) => `q|${it.id}`;

  it('shuffle keeps every element', () => {
    const a = shuffle([1, 2, 3, 4, 5], rng(1));
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('mixed rounds pick a different selection and order each time', () => {
    const r = rng(7);
    const a = buildRound('mixed', many, new Map(), { size: 10, now: 0, rng: r, keyOf }).map((i) => i.id);
    const b = buildRound('mixed', many, new Map(), { size: 10, now: 0, rng: r, keyOf }).map((i) => i.id);
    expect(a).toHaveLength(10);
    expect(new Set(a).size).toBe(10);
    expect(a).not.toEqual(b);
  });
  it('weights due and often-missed items up', () => {
    const now = 10 * DAY;
    const prog = new Map<string, ItemProgress>();
    many.forEach((it, i) => {
      if (i === 0) prog.set(keyOf(it), { ...newProgress(keyOf(it)), seen: 3, lapses: 3, due: 0 });
      else prog.set(keyOf(it), { ...newProgress(keyOf(it)), box: 5, seen: 5, due: now + 20 * DAY });
    });
    const r = rng(3);
    let hits = 0;
    for (let k = 0; k < 200; k++) if (buildRound('mixed', many, prog, { size: 5, now, rng: r, keyOf }).some((i) => i.id === 'x0')) hits++;
    expect(hits).toBeGreaterThan(150);
  });
  it('due rounds only include due items; all rounds include everything', () => {
    const now = 5 * DAY;
    const prog = new Map<string, ItemProgress>([[keyOf(items[0]), { ...newProgress(keyOf(items[0])), seen: 1, due: now + DAY }]]);
    expect(buildRound('due', items, prog, { size: 99, now, keyOf }).map((i) => i.id).sort()).toEqual(['c1-mc-1', 'c2-tf-1']);
    expect(buildRound('all', items, prog, { size: 1, now, keyOf })).toHaveLength(3);
  });
  it('weightedSample never returns more than asked or duplicates', () => {
    const out = weightedSample([1, 2, 3], 5, () => 1, rng(2));
    expect([...out].sort()).toEqual([1, 2, 3]);
  });
  it('choice order shuffles unless shuffle is false', () => {
    expect(choiceOrder(2, false)).toEqual([0, 1]);
    expect([...choiceOrder(4, true, rng(5))].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('playback triggers', () => {
  const { quiz } = parseQuiz(JSON.stringify(sample));
  it('only normal playback steps count, not seeks', () => {
    expect(isPlayStep(40.8, 41.1)).toBe(true);
    expect(isPlayStep(10, 50)).toBe(false);
    expect(isPlayStep(50, 40)).toBe(false);
  });
  it('finds crossed checkpoints', () => {
    expect(crossedCheckpoints(40.8, 41.1, quiz.items).map((i) => i.id)).toEqual(['c1-mc-1']);
    expect(crossedCheckpoints(41, 41.3, quiz.items)).toEqual([]);
    expect(crossedCheckpoints(0, 60, quiz.items)).toEqual([]);
  });
  it('asks only the items marked with a checkpoint, or all of them when none is marked', () => {
    const [a, b] = quiz.items;
    const marked = { ...a, checkpoint: 30 };
    const plain = { ...b, checkpoint: undefined };
    expect(checkpointItems([marked, plain])).toEqual([marked]);
    expect(checkpointItems([{ ...a, checkpoint: undefined }, plain])).toHaveLength(2);
  });
  it('finds crossed chapter ends, including the last one', () => {
    expect(crossedChapterEnd(119.8, 120.1, quiz.chapters, 300)).toBe(1);
    expect(crossedChapterEnd(299.2, 299.6, quiz.chapters, 300)).toBe(2);
    expect(crossedChapterEnd(100, 101, quiz.chapters, 300)).toBeNull();
  });
});
