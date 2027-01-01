/** Quiz cache, Leitner progress and per-quiz settings in IndexedDB. */
import { idbDelete, idbGet, idbGetAll, idbPut, kvGet, kvSet } from '../idb';
import { loadQuizPlayback } from '../settings';
import { parseQuiz } from './parse';
import { newProgress, progressKey, review } from './srs';
import type { Grade, ItemProgress, Quiz, QuizSettings } from './types';

export interface CachedQuiz {
  id: string;
  title: string;
  mediaName: string;
  itemCount: number;
  text: string;
  savedAt: number;
}

/** Parse a quiz file and keep its text so the Study screen works without the media. */
export async function cacheQuiz(text: string): Promise<{ quiz: Quiz; warnings: string[] }> {
  const res = parseQuiz(text);
  const rec: CachedQuiz = {
    id: res.quiz.id,
    title: res.quiz.title,
    mediaName: res.quiz.media?.name ?? '',
    itemCount: res.quiz.items.length,
    text,
    savedAt: Date.now(),
  };
  try {
    await idbPut('quizzes', rec);
  } catch {
    /* storage unavailable: the quiz still works for this session */
  }
  return res;
}

export async function listCachedQuizzes(): Promise<CachedQuiz[]> {
  try {
    return (await idbGetAll<CachedQuiz>('quizzes')).sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  } catch {
    return [];
  }
}

export async function loadCachedQuiz(id: string): Promise<Quiz | null> {
  const rec = await idbGet<CachedQuiz>('quizzes', id).catch(() => undefined);
  return rec ? parseQuiz(rec.text).quiz : null;
}

export async function deleteCachedQuiz(id: string, withProgress: boolean) {
  await idbDelete('quizzes', id);
  if (withProgress) await idbDelete('quizProgress', IDBKeyRange.bound(`${id}|`, `${id}|￿`));
}

export async function loadProgress(quizId: string): Promise<Map<string, ItemProgress>> {
  const m = new Map<string, ItemProgress>();
  try {
    for (const p of await idbGetAll<ItemProgress>('quizProgress')) if (p.key.startsWith(`${quizId}|`)) m.set(p.key, p);
  } catch {
    /* no storage */
  }
  return m;
}

/** Record an answer (study or playback) and return the updated progress. Saved immediately. */
export async function recordAnswer(quizId: string, itemId: string, grade: Grade, prev?: ItemProgress): Promise<ItemProgress> {
  const key = progressKey(quizId, itemId);
  const base = prev ?? (await idbGet<ItemProgress>('quizProgress', key).catch(() => undefined)) ?? newProgress(key);
  const next = review(base, grade, Date.now());
  await idbPut('quizProgress', next).catch(() => undefined);
  return next;
}

const settingsKey = (id: string) => `quiz.settings.${id}`;

/** What was chosen for this file in the player; else the app's setting (Ajustes: questions off by default). */
export async function getSettings(quiz: Quiz): Promise<QuizSettings> {
  const s = await kvGet<QuizSettings>(settingsKey(quiz.id)).catch(() => undefined);
  return s ?? { ...quiz.defaults, playback: loadQuizPlayback() };
}

export const saveSettings = (quizId: string, s: QuizSettings) => kvSet(settingsKey(quizId), s).catch(() => undefined);
