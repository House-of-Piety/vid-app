/** Parser / validator for `.quiz.json` (pure, no DOM). */
import type { ChoiceItem, FlashcardItem, MultiItem, PlaybackMode, Quiz, QuizChapter, QuizItem, QuizKind } from './types';

export class QuizError extends Error {}

export interface ParseResult {
  quiz: Quiz;
  /** Items that were skipped, with a plain reason (e.g. calculation items, not supported yet). */
  warnings: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** Only embedded pictures: the app never loads anything from the network for a quiz. */
const IMAGE_URI = /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/;
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function parseQuiz(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new QuizError('Este archivo de test no es un JSON válido.');
  }
  if (!isObj(raw) || raw.format !== 'chapter-player-quiz') throw new QuizError('Esto no es un archivo de test de Chapter Player.');
  const version = num(raw.version) ?? 0;
  if (Math.floor(version) > 1) throw new QuizError(`Este archivo de test es de la versión ${version}; esta app lee la versión 1. Actualiza la app.`);
  const id = str(raw.id);
  if (!id) throw new QuizError('El archivo de test no tiene id.');

  const chapters: QuizChapter[] = (Array.isArray(raw.chapters) ? raw.chapters : [])
    .filter(isObj)
    .map((c, i) => ({ index: num(c.index) ?? i + 1, title: str(c.title) ?? `Capítulo ${i + 1}`, start: num(c.start) ?? 0 }))
    .sort((a, b) => a.start - b.start);

  const d = isObj(raw.defaults) ? raw.defaults : {};
  const playback: PlaybackMode = d.playback === 'off' || d.playback === 'end' || d.playback === 'checkpoints' ? d.playback : 'checkpoints';

  // pictures: a table of data URIs shared by items (`image` is a key of it, or a data URI itself)
  const images = new Map<string, string>();
  if (isObj(raw.images)) for (const [k, v] of Object.entries(raw.images)) if (typeof v === 'string' && IMAGE_URI.test(v)) images.set(k, v);
  const imageOf = (v: unknown) => (typeof v !== 'string' ? undefined : (images.get(v) ?? (IMAGE_URI.test(v) ? v : undefined)));

  const warnings: string[] = [];
  const items: QuizItem[] = [];
  const seen = new Set<string>();
  let calcSkipped = 0;
  for (const r of Array.isArray(raw.items) ? raw.items : []) {
    if (!isObj(r)) continue;
    const itemId = str(r.id);
    if (!itemId || seen.has(itemId)) {
      warnings.push(`Se ha saltado un elemento sin id o con el id repetido (${itemId ?? '?'}).`);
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
      image: imageOf(r.image),
      imageAlt: str(r.imageAlt),
    };
    if (r.image !== undefined && !base.image) warnings.push(`La pregunta ${itemId} no tiene su imagen (falta en el archivo).`);
    if (r.type === 'flashcard') {
      const front = str(r.front);
      const back = str(r.back);
      if (!front || !back) {
        warnings.push(`Se ha saltado la tarjeta ${itemId}: le falta el anverso o el reverso.`);
        continue;
      }
      items.push({ ...base, type: 'flashcard', front, back, hint: str(r.hint) } satisfies FlashcardItem);
    } else if (r.type === 'choice') {
      const prompt = str(r.prompt);
      const choices = Array.isArray(r.choices) ? r.choices.map((c) => String(c)) : [];
      const answer = num(r.answer);
      if (!prompt || choices.length < 2 || answer === undefined || answer < 0 || answer >= choices.length || answer % 1) {
        warnings.push(`Se ha saltado la pregunta ${itemId}: el enunciado, las opciones o la respuesta no son válidos.`);
        continue;
      }
      items.push({ ...base, type: 'choice', prompt, choices, answer, explanation: str(r.explanation), shuffle: r.shuffle !== false } satisfies ChoiceItem);
    } else if (r.type === 'multi') {
      const prompt = str(r.prompt);
      const choices = Array.isArray(r.choices) ? r.choices.map((c) => String(c)) : [];
      const raw = Array.isArray(r.answers) ? r.answers : null;
      const answers = raw ? [...new Set(raw.filter((a): a is number => typeof a === 'number' && a % 1 === 0))].sort((a, b) => a - b) : [];
      if (!prompt || choices.length < 2 || !raw || answers.length !== raw.length || answers.some((a) => a < 0 || a >= choices.length)) {
        warnings.push(`Se ha saltado la pregunta ${itemId}: el enunciado, las opciones o las respuestas no son válidos.`);
        continue;
      }
      items.push({ ...base, type: 'multi', prompt, choices, answers, explanation: str(r.explanation), shuffle: r.shuffle !== false } satisfies MultiItem);
    } else if (r.type === 'calc') {
      calcSkipped++;
      continue;
    } else {
      warnings.push(`Se ha saltado el elemento ${itemId}: tipo desconocido «${String(r.type)}».`);
      continue;
    }
    seen.add(itemId);
  }
  if (calcSkipped) warnings.push(`Se han saltado ${calcSkipped} ejercicio(s) de cálculo: esta versión todavía no admite cálculos.`);
  if (!items.length) throw new QuizError('El archivo de test no tiene preguntas utilizables.');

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

const TF = /^(verdadero|falso|true|false|v|f|cierto)$/i;
/** Which kind of question an item is (for choosing types in Study). */
export function kindOf(it: QuizItem): QuizKind {
  if (it.type === 'flashcard' || it.type === 'multi') return it.type;
  return it.choices.length === 2 && it.choices.every((c) => TF.test(c.trim())) ? 'tf' : 'single';
}

/** Question text and the right answer as text (lists, review). */
export const questionOf = (it: QuizItem) => (it.type === 'flashcard' ? it.front : it.prompt);
export function answerOf(it: QuizItem): string {
  if (it.type === 'flashcard') return it.back;
  if (it.type === 'choice') return it.choices[it.answer];
  return it.answers.length ? it.answers.map((a) => it.choices[a]).join(' · ') : 'Ninguna';
}

/** Right when exactly the right options are marked (none, some or all can be right). */
export const multiRight = (answers: number[], marked: Set<number>) => answers.length === marked.size && answers.every((a) => marked.has(a));

/** The second at which an item is asked in Checkpoints mode. */
export const checkpointOf = (it: QuizItem) => it.checkpoint ?? it.source.end;

/** End time of each quiz chapter (start of the next one, or the media duration). */
export function chapterEnds(chapters: QuizChapter[], duration: number): { index: number; end: number }[] {
  return chapters.map((c, i) => ({ index: c.index, end: chapters[i + 1]?.start ?? duration }));
}

const plain = (x: string) =>
  x
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** The chapter's title would give the answer away (e.g. "¿A qué movimiento pertenece?" in the chapter of that movement). */
export function chapterGivesAway(it: QuizItem, chapterTitle: string): boolean {
  const t = plain(chapterTitle);
  if (t.length < 3) return false;
  const answers = it.type === 'flashcard' ? [] : it.type === 'choice' ? [it.choices[it.answer]] : it.answers.map((a) => it.choices[a]);
  return answers.map(plain).some((a) => a.length >= 3 && (t.includes(a) || a.includes(t)));
}
