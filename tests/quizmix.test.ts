import { describe, expect, it } from 'vitest';
import { answerOf, kindOf, multiRight, parseQuiz } from '../src/lib/quiz/parse';
import { MIX_DEFAULTS, countKinds, orderByMix, randomRound, randomRoundSize, type StudyMix } from '../src/lib/quiz/mix';

const file = (items: unknown[]) => JSON.stringify({ format: 'chapter-player-quiz', version: 1, id: 'q', items });
const base = (id: string) => ({ id, chapter: 1, source: { start: 0, end: 1 } });
const fc = (id: string) => ({ ...base(id), type: 'flashcard', front: 'f', back: 'b' });
const mc = (id: string) => ({ ...base(id), type: 'choice', prompt: 'p', choices: ['a', 'b', 'c', 'd'], answer: 1 });
const tf = (id: string) => ({ ...base(id), type: 'choice', prompt: 'p', choices: ['Verdadero', 'Falso'], answer: 0, shuffle: false });
const ms = (id: string, answers: number[] = [0, 2]) => ({ ...base(id), type: 'multi', prompt: 'p', choices: ['a', 'b', 'c', 'd'], answers });

describe('select-all-that-apply items', () => {
  it('parses multi with any number of right answers, including none and all', () => {
    const q = parseQuiz(file([ms('a'), ms('none', []), ms('all', [0, 1, 2, 3])])).quiz;
    expect(q.items.map((i) => (i.type === 'multi' ? i.answers : null))).toEqual([[0, 2], [], [0, 1, 2, 3]]);
    expect(q.items[0].type === 'multi' && q.items[0].shuffle).toBe(true);
    expect(answerOf(q.items[1])).toBe('Ninguna');
    expect(answerOf(q.items[0])).toBe('a · c');
  });
  it('skips invalid multi items with a warning', () => {
    const r = parseQuiz(file([mc('ok'), ms('bad', [7]), { ...ms('noarr'), answers: 1 }, ms('dup', [1, 1])]));
    expect(r.quiz.items.map((i) => i.id)).toEqual(['ok']);
    expect(r.warnings).toHaveLength(3);
  });
  it('is right only with exactly the right set', () => {
    expect(multiRight([0, 2], new Set([2, 0]))).toBe(true);
    expect(multiRight([0, 2], new Set([0]))).toBe(false);
    expect(multiRight([0, 2], new Set([0, 1, 2]))).toBe(false);
    expect(multiRight([], new Set())).toBe(true);
    expect(multiRight([], new Set([1]))).toBe(false);
  });
});

describe('study mix', () => {
  const items = parseQuiz(
    file([
      ...Array.from({ length: 12 }, (_, i) => fc(`fc${i}`)),
      ...Array.from({ length: 8 }, (_, i) => mc(`mc${i}`)),
      ...Array.from({ length: 6 }, (_, i) => tf(`tf${i}`)),
      ...Array.from({ length: 3 }, (_, i) => ms(`ms${i}`)),
    ]),
  ).quiz.items;
  const keyOf = (it: { id: string }) => it.id;

  it('tells the kinds apart', () => {
    expect(countKinds(items)).toEqual({ flashcard: 12, single: 8, tf: 6, multi: 3 });
    expect(kindOf(parseQuiz(file([{ ...tf('x'), choices: ['True', 'False'] }])).quiz.items[0])).toBe('tf');
    expect(kindOf(parseQuiz(file([{ ...mc('x'), choices: ['Sí', 'No'] }])).quiz.items[0])).toBe('single');
  });
  it('a random round takes the chosen number of each kind (all when fewer)', () => {
    const r = randomRound(items, MIX_DEFAULTS, new Map(), { now: 0, keyOf });
    expect(countKinds(r)).toEqual({ flashcard: 10, single: 8, tf: 5, multi: 3 });
    expect(randomRoundSize(items, MIX_DEFAULTS)).toBe(26);
    const all: StudyMix = { ...MIX_DEFAULTS, kinds: MIX_DEFAULTS.kinds.map((k) => ({ ...k, count: 0 })) };
    expect(randomRound(items, all, new Map(), { now: 0, keyOf })).toHaveLength(29);
  });
  it('leaves out kinds that are off and groups kinds in the chosen order', () => {
    const mix: StudyMix = {
      order: 'grouped',
      kinds: [
        { kind: 'multi', on: true, count: 2 },
        { kind: 'tf', on: true, count: 3 },
        { kind: 'flashcard', on: false, count: 10 },
        { kind: 'single', on: true, count: 1 },
      ],
    };
    const r = randomRound(items, mix, new Map(), { now: 0, keyOf });
    expect(r.map(kindOf)).toEqual(['multi', 'multi', 'tf', 'tf', 'tf', 'single']);
    expect(orderByMix(items, mix).some((it) => kindOf(it) === 'flashcard')).toBe(false);
    expect(orderByMix(items, mix).map(kindOf).slice(0, 3)).toEqual(['multi', 'multi', 'multi']);
  });
});
