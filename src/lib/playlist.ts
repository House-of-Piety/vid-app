/**
 * "Play all" (pure, tested): the videos of a pack played one after another as if they were the chapters of one
 * long video. Nothing is joined on disk: the player shows one timeline made of the parts' durations.
 */
import type { Chapter } from './chapters/types';
import { baseOf, isSourceFolder, playabilityProblem, type MediaItem } from './media';

export interface Playlist {
  /** The pack's name; also the key under which the last video played is remembered. */
  title: string;
  items: MediaItem[];
  /** Some videos aren't on this device yet: only their .chapters.vtt is read ahead. */
  online?: boolean;
}

export interface Part {
  title: string;
  /** Seconds; 0 while unknown (an online file not opened yet and without chapters). */
  duration: number;
  chapters: Chapter[];
}

export interface Timeline {
  /** Where each part starts on the whole timeline. */
  starts: number[];
  total: number;
  /** Every part's chapters, in whole-timeline seconds. A part without chapters counts as one. */
  chapters: Chapter[];
  /** For each part, the index of its first chapter in `chapters`. */
  firstChapter: number[];
}

/** What "play all" plays, in order: one file per base name (the video rather than its audio), by name, no source material. */
export function playAllItems(media: MediaItem[]): MediaItem[] {
  const byBase = new Map<string, MediaItem>();
  for (const m of media) {
    if (isSourceFolder(m.folder) || playabilityProblem(m.name)) continue;
    const base = baseOf(m.name).normalize('NFC').toLowerCase();
    const had = byBase.get(base);
    if (!had || (had.kind === 'audio' && m.kind === 'video')) byBase.set(base, m);
  }
  return [...byBase.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function buildTimeline(parts: Part[]): Timeline {
  const starts: number[] = [];
  const firstChapter: number[] = [];
  const chapters: Chapter[] = [];
  let at = 0;
  for (const p of parts) {
    starts.push(at);
    firstChapter.push(chapters.length);
    const end = at + p.duration;
    if (!p.chapters.length) chapters.push({ title: p.title, start: at, end });
    p.chapters.forEach((c, i) =>
      chapters.push({ ...c, start: i === 0 ? at : at + c.start, end: i === p.chapters.length - 1 ? Math.max(end, at + c.start) : at + c.end }),
    );
    at = end;
  }
  return { starts, total: at, chapters, firstChapter };
}

/** Whole-timeline second → which part and the second inside it. */
export function locate(tl: Timeline, t: number): { index: number; t: number } {
  const x = Math.min(Math.max(0, t), tl.total);
  let index = 0;
  for (let i = 1; i < tl.starts.length; i++) if (tl.starts[i] <= x + 0.001) index = i;
  // the very end belongs to the last part that has a length
  while (index > 0 && tl.starts[index] >= tl.total) index--;
  return { index, t: Math.max(0, x - tl.starts[index]) };
}

/** Which part a chapter of the whole list belongs to, and its start inside that part. */
export function locateChapter(tl: Timeline, chapter: number): { index: number; t: number } {
  let index = 0;
  for (let i = 1; i < tl.firstChapter.length; i++) if (tl.firstChapter[i] <= chapter) index = i;
  return { index, t: Math.max(0, (tl.chapters[chapter]?.start ?? 0) - tl.starts[index]) };
}

// The last video played with "play all" of each pack (the spot inside it is the video's own resume position).
const KEY = 'playAll:';
export function rememberPlayAll(title: string, name: string | null) {
  try {
    if (name) localStorage.setItem(KEY + title, name);
    else localStorage.removeItem(KEY + title);
  } catch {
    /* storage full or blocked: starts from the first video next time */
  }
}
export function playAllStart(p: Playlist): MediaItem {
  let last: string | null = null;
  try {
    last = localStorage.getItem(KEY + p.title);
  } catch {
    /* blocked */
  }
  return p.items.find((i) => i.name === last) ?? p.items[0];
}
