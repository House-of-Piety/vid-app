import { describe, expect, it } from 'vitest';
import { buildRound, makeClips, type PackSource } from '../src/lib/shorts';
import type { Cue } from '../src/lib/chapters/vtt';
import type { QuizItem } from '../src/lib/quiz/types';

/** Cues of `len` s each; every `sentence`-th ends a sentence. */
function cues(n: number, len = 4, sentence = 3, from = 0): Cue[] {
  return Array.from({ length: n }, (_, i) => ({
    start: from + i * len,
    end: from + (i + 1) * len,
    text: (i + 1) % sentence === 0 ? `frase ${i}.` : `parte ${i}`,
  }));
}

describe('makeClips', () => {
  it('cuts at sentence ends between 30 and 60 s', () => {
    const clips = makeClips('m', cues(60), []);
    expect(clips.length).toBeGreaterThan(3);
    for (const c of clips.slice(0, -1)) {
      expect(c.end - c.start).toBeGreaterThanOrEqual(30);
      expect(c.end - c.start).toBeLessThanOrEqual(60);
      expect(c.end % 12).toBe(0); // a sentence ends every 3 cues of 4 s
    }
    // contiguous, no gaps or overlaps
    for (let i = 1; i < clips.length; i++) expect(clips[i].start).toBe(clips[i - 1].end);
    expect(clips[0].n).toBe(1);
    expect(clips.at(-1)!.of).toBe(clips.length);
  });

  it('never crosses a chapter and keeps the chapter title', () => {
    const chapters = [
      { start: 0, end: 50, title: 'Uno' },
      { start: 50, end: 300, title: 'Dos' },
    ];
    const clips = makeClips('m', cues(60, 5, 2), chapters);
    for (const c of clips) {
      const inOne = (c.end <= 50 && c.start >= 0) || c.start >= 50;
      expect(inOne).toBe(true);
    }
    expect(clips[0].chapterTitle).toBe('Uno');
    expect(clips.at(-1)!.chapterTitle).toBe('Dos');
  });

  it('cuts long runs without a sentence end at 60 s, and a single long cue stays one clip', () => {
    const run = makeClips('m', cues(40, 4, 1000), []);
    for (const c of run.slice(0, -1)) expect(c.end - c.start).toBeLessThanOrEqual(60);
    const one = makeClips('m', [{ start: 0, end: 90, text: 'muy larga.' }], []);
    expect(one).toHaveLength(1);
  });

  it('joins a short tail to the clip before it', () => {
    const clips = makeClips('m', cues(11, 4, 3), []); // 44 s: 36 s clip + 8 s tail
    expect(clips).toHaveLength(1);
    expect(clips[0].end).toBe(44);
  });
});

describe('buildRound', () => {
  const item = (id: string, t: number): QuizItem => ({ id, type: 'flashcard', front: id, back: id, chapter: 1, source: { start: t - 5, end: t } });
  const src = (pack: string, time: number, quiz = true): PackSource => ({
    pack,
    time,
    clips: makeClips(pack, cues(150), []),
    quizId: quiz ? `q-${pack}` : undefined,
    items: quiz ? [item('a', 20), item('b', 100), item('c', 400)] : [],
  });
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  it('mixes packs, continues each pack in order, puts quizzes in and ends with the end card', () => {
    const cards = buildRound([src('A', 0), src('B', 0)], {}, new Map(), 1, { clips: 8, quizEvery: 4, rng });
    expect(cards.at(-1)).toEqual({ kind: 'end', round: 1 });
    const clips = cards.filter((c) => c.kind === 'clip');
    expect(clips).toHaveLength(8);
    for (let i = 1; i < clips.length; i++) expect(clips[i].pack).not.toBe(clips[i - 1].pack); // alternates when it can
    for (const p of ['A', 'B']) {
      const starts = clips.filter((c) => c.pack === p).map((c) => (c.kind === 'clip' ? c.clip.start : 0));
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      expect(starts[0]).toBe(0);
    }
    expect(cards.filter((c) => c.kind === 'quiz').length).toBeGreaterThanOrEqual(1);
    // quiz items asked are about clips just watched
    const q = cards.find((c) => c.kind === 'quiz')!;
    expect(q.kind === 'quiz' && ['a', 'b'].includes(q.item.id)).toBe(true);
  });

  it('starts after the clips already seen', () => {
    const a = src('A', 0, false);
    const seen = Object.fromEntries(a.clips.slice(0, 3).map((c, i) => [c.key, i + 1]));
    const cards = buildRound([a], seen, new Map(), 1, { clips: 2, rng });
    const first = cards[0];
    expect(first.kind === 'clip' && first.clip.key).toBe(a.clips[3].key);
  });

  it('is empty without clips', () => {
    expect(buildRound([{ pack: 'X', time: 0, clips: [], items: [] }], {}, new Map(), 1)).toEqual([]);
  });
});
