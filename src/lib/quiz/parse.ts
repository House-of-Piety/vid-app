/** Parser / validator for `.quiz.json` (pure, no DOM). */
import type { ChoiceItem, FlashcardItem, PlaybackMode, Quiz, QuizChapter, QuizItem } from './types';

export class QuizError extends Error {}

export interface ParseResult {
  quiz: Quiz;
  /** Items that were skipped, with a plain reason (e.g. calculation items, not supported yet). */
  warnings: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function parseQuiz(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new QuizError("This quiz file isn't valid JSON.");
  }
  if (!isObj(raw) || raw.format !== 'chapter-player-quiz') throw new QuizError("This isn't a Chapter Player quiz file.");
  const version = num(raw.version) ?? 0;
  if (Math.floor(version) > 1) throw new QuizError(`This quiz file is version ${version}; this app reads version 1. Update the app.`);
  const id = str(raw.id);
  if (!id) throw new QuizError('The quiz file has no id.');

  const chapters: QuizChapter[] = (Array.isArray(raw.chapters) ? raw.chapters : [])
    .filter(isObj)
    .map((c, i) => ({ index: num(c.index) ?? i + 1, title: str(c.title) ?? `Chapter ${i + 1}`, start: num(c.start) ?? 0 }))
    .sort((a, b) => a.start - b.start);

  const d = isObj(raw.defaults) ? raw.defaults : {};
  const playback: PlaybackMode = d.playback === 'off' || d.playback === 'end' || d.playback === 'checkpoints' ? d.playback : 'checkpoints';

  const warnings: string[] = [];
  const items: QuizItem[] = [];
  const seen = new Set<string>();
  let calcSkipped = 0;
  for (const r of Array.isArray(raw.items) ? raw.items : []) {
    if (!isObj(r)) continue;
    const itemId = str(r.id);
    if (!itemId || seen.has(itemId)) {
      warnings.push(`Skipped an item with a missing or repeated id (${itemId ?? '?'}).`);
      continue;
    }
    const src = isObj(r.source) ? r.source : {};
    const start = num(src.start) ?? 0;
    const end = num(src.end) ?? start;
    const base = {
      id: itemId,
      chapter: num(r.chapter) ?? 1,
      source: { start, end: Math.max(start, end) },
      checkpoint: num(r.checkpoint),
      tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : undefined,
    };
    if (r.type === 'flashcard') {
      const front = str(r.front);
      const back = str(r.back);
      if (!front || !back) {
        warnings.push(`Skipped flashcard ${itemId}: front or back is missing.`);
        continue;
      }
      items.push({ ...base, type: 'flashcard', front, back, hint: str(r.hint) } satisfies FlashcardItem);
    } else if (r.type === 'choice') {
      const prompt = str(r.prompt);
      const choices = Array.isArray(r.choices) ? r.choices.map((c) => String(c)) : [];
      const answer = num(r.answer);
      if (!prompt || choices.length < 2 || answer === undefined || answer < 0 || answer >= choices.length || answer % 1) {
        warnings.push(`Skipped question ${itemId}: prompt, choices or answer is invalid.`);
        continue;
      }
      items.push({ ...base, type: 'choice', prompt, choices, answer, explanation: str(r.explanation), shuffle: r.shuffle !== false } satisfies ChoiceItem);
    } else if (r.type === 'calc') {
      calcSkipped++;
      continue;
    } else {
      warnings.push(`Skipped item ${itemId}: unknown type "${String(r.type)}".`);
      continue;
    }
    seen.add(itemId);
  }
  if (calcSkipped) warnings.push(`${calcSkipped} calculation item(s) skipped: calculations aren't supported in this version yet.`);
  if (!items.length) throw new QuizError('The quiz file has no usable questions.');

  const media = isObj(raw.media) && str(raw.media.name) ? { name: str(raw.media.name)!, duration: num(raw.media.duration) ?? 0 } : undefined;
  return {
    quiz: {
      format: 'chapter-player-quiz',
      version: 1,
      id,
      title: str(raw.title) ?? media?.name ?? 'Quiz',
      lang: str(raw.lang) ?? '',
      media,
      chapters,
      defaults: { playback, mustAnswer: d.mustAnswer === true },
      items,
    },
    warnings,
  };
}

/** The second at which an item is asked in Checkpoints mode. */
export const checkpointOf = (it: QuizItem) => it.checkpoint ?? it.source.end;

/** End time of each quiz chapter (start of the next one, or the media duration). */
export function chapterEnds(chapters: QuizChapter[], duration: number): { index: number; end: number }[] {
  return chapters.map((c, i) => ({ index: c.index, end: chapters[i + 1]?.start ?? duration }));
}
