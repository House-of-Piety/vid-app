import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../src/lib/media';
import { buildTimeline, locate, locateChapter, playAllItems } from '../src/lib/playlist';

const item = (name: string, folder = 'Pack') =>
  ({ id: `${folder}/${name}`, name, folder, size: 1, ext: name.split('.').pop()!, kind: /mp4$/.test(name) ? 'video' : 'audio', getFile: async () => new File([], name) }) as unknown as MediaItem;

describe('play all: what is played', () => {
  it('sorts by name with numbers, one file per base name, video before audio, no source material', () => {
    const got = playAllItems([item('T - 10 - J.mp4'), item('T - 2 - B.m4b'), item('T - 1 - A.mp3'), item('T - 1 - A.mp4'), item('extra.mp4', 'Pack/Source - Pack')]);
    expect(got.map((i) => i.name)).toEqual(['T - 1 - A.mp4', 'T - 2 - B.m4b', 'T - 10 - J.mp4']);
  });
});

describe('play all: one timeline', () => {
  const tl = buildTimeline([
    { title: 'A', duration: 100, chapters: [{ title: 'a1', start: 0, end: 40 }, { title: 'a2', start: 40, end: 99 }] },
    { title: 'B', duration: 50, chapters: [] },
    { title: 'C', duration: 30, chapters: [{ title: 'c1', start: 0.5, end: 10 }, { title: 'c2', start: 10, end: 30 }] },
  ]);
  it('puts the parts end to end', () => {
    expect(tl.starts).toEqual([0, 100, 150]);
    expect(tl.total).toBe(180);
    expect(tl.firstChapter).toEqual([0, 2, 3]);
    expect(tl.chapters.map((c) => [c.title, c.start, c.end])).toEqual([
      ['a1', 0, 40],
      ['a2', 40, 100],
      ['B', 100, 150],
      ['c1', 150, 160],
      ['c2', 160, 180],
    ]);
  });
  it('finds the part and second of any point', () => {
    expect(locate(tl, 0)).toEqual({ index: 0, t: 0 });
    expect(locate(tl, 99.5)).toEqual({ index: 0, t: 99.5 });
    expect(locate(tl, 100)).toEqual({ index: 1, t: 0 });
    expect(locate(tl, 175)).toEqual({ index: 2, t: 25 });
    expect(locate(tl, -5)).toEqual({ index: 0, t: 0 });
    expect(locate(tl, 999)).toEqual({ index: 2, t: 30 });
  });
  it('finds the part of a chapter', () => {
    expect(locateChapter(tl, 1)).toEqual({ index: 0, t: 40 });
    expect(locateChapter(tl, 2)).toEqual({ index: 1, t: 0 });
    expect(locateChapter(tl, 4)).toEqual({ index: 2, t: 10 });
  });
  it('a part of unknown length at the end keeps the total and is reached by its chapter', () => {
    const u = buildTimeline([{ title: 'A', duration: 10, chapters: [] }, { title: 'B', duration: 0, chapters: [] }]);
    expect(u.total).toBe(10);
    expect(locate(u, 10).index).toBe(0);
    expect(locateChapter(u, 1)).toEqual({ index: 1, t: 0 });
  });
});
