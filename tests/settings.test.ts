import { describe, expect, it } from 'vitest';
import { askTimes, crossedCheckpoints, endsSentence } from '../src/lib/quiz/trigger';
import { buildRound, type Clip, type PackSource } from '../src/lib/shorts';
import type { QuizItem } from '../src/lib/quiz/types';

const item = (id: string, end: number, checkpoint?: number): QuizItem => ({
  id,
  type: 'flashcard',
  chapter: 1,
  source: { start: end - 3, end },
  checkpoint,
  front: 'f',
  back: 'b',
});
// one cue every 4 s; a sentence ends at 12, 24, 36, … (like the narration)
const cues = Array.from({ length: 40 }, (_, i) => ({ start: i * 4, end: (i + 1) * 4, text: (i + 1) % 3 === 0 ? 'fin.' : 'sigue' }));
const chapters = [
  { index: 1, title: 'Uno', start: 0 },
  { index: 2, title: 'Dos', start: 100 },
];

describe('askTimes (quiz checkpoint timing)', () => {
  it('no delay and no sentence wait = the file checkpoint', () => {
    const m = askTimes([item('a', 30, 31)], { delay: 0, sentenceEnd: false, cues, chapters, duration: 160 });
    expect(m.get('a')).toBe(31);
  });
  it('adds the delay, then waits for the end of the sentence', () => {
    const m = askTimes([item('a', 30, 31)], { delay: 20, sentenceEnd: true, cues, chapters, duration: 160 });
    // 31 + 20 = 51 → next sentence end at 60
    expect(m.get('a')).toBeCloseTo(60.2);
    expect(askTimes([item('a', 30, 31)], { delay: 20, sentenceEnd: false, cues, chapters, duration: 160 }).get('a')).toBe(51);
  });
  it('falls back to source.end and never goes past its chapter', () => {
    const m = askTimes([item('a', 90)], { delay: 30, sentenceEnd: true, cues, chapters, duration: 160 });
    expect(m.get('a')).toBeCloseTo(99.7);
    // last chapter: capped before the end of the media
    expect(askTimes([item('b', 150)], { delay: 60, sentenceEnd: false, cues, chapters, duration: 160 }).get('b')).toBeCloseTo(159.4 - 0.3);
  });
  it('is used by crossedCheckpoints', () => {
    const items = [item('a', 30, 31)];
    const m = askTimes(items, { delay: 20, sentenceEnd: false, cues, chapters, duration: 160 });
    expect(crossedCheckpoints(30.8, 31.1, items, (it) => m.get(it.id)!)).toEqual([]);
    expect(crossedCheckpoints(50.8, 51.1, items, (it) => m.get(it.id)!).map((i) => i.id)).toEqual(['a']);
  });
  it('sentence ends', () => {
    expect(endsSentence('la medida;')).toBe(false);
    expect(endsSentence('máquina.')).toBe(true);
    expect(endsSentence('¿verdad?»')).toBe(true);
  });
});

describe('Shorts settings in buildRound', () => {
  const clips = (pack: string, n: number): Clip[] =>
    Array.from({ length: n }, (_, i) => ({ key: `${pack}|${i}`, mediaKey: pack, start: i * 40, end: (i + 1) * 40, chapter: 0, chapterTitle: '', n: i + 1, of: n }));
  const src = (pack: string, weight?: number): PackSource => ({ pack, time: 0, clips: clips(pack, 50), items: [], weight });
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  it('round size and no quiz cards with quizEvery 0', () => {
    const r = buildRound([src('A'), src('B')], {}, new Map(), 1, { clips: 6, quizEvery: 0, rng });
    expect(r.filter((c) => c.kind === 'clip')).toHaveLength(6);
    expect(r.at(-1)!.kind).toBe('end');
  });
  it('a high-priority pack comes up more often', () => {
    const count = { A: 0, B: 0, C: 0 } as Record<string, number>;
    for (let k = 0; k < 200; k++) {
      const r = buildRound([src('A', 4), src('B', 1), src('C', 1)], {}, new Map(), 1, { clips: 12, rng });
      for (const c of r) if (c.kind === 'clip') count[c.pack]++;
    }
    expect(count.A).toBeGreaterThan(count.B * 1.5);
    expect(count.A).toBeGreaterThan(count.C * 1.5);
  });
});
