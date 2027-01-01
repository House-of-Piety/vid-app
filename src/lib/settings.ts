/**
 * App-wide settings from the Settings tab (localStorage, read synchronously):
 * - Shorts: which kept packs go into the feed, a priority per pack, clips per round, a quiz card every N clips.
 * - Quiz timing: how long after a checkpoint a question is asked, and whether to wait for the end of the sentence.
 */

export type Priority = 'high' | 'normal' | 'low';
export const PRIORITY_WEIGHT: Record<Priority, number> = { high: 4, normal: 1, low: 0.25 };
export const PRIORITY_LABEL: Record<Priority, string> = { high: 'Alta', normal: 'Normal', low: 'Baja' };

export interface ShortsSettings {
  /** Packs left out of Shorts (exclusion, so a newly kept pack is in by default). */
  excluded: string[];
  /** Pack → priority; missing = normal. */
  priority: Record<string, Priority>;
  /** Clips per round. */
  clips: number;
  /** A quiz card after this many clips; 0 = no quiz cards. */
  quizEvery: number;
  /** Questions asked at each quiz break. */
  quizCount: number;
  /** 'clips' = 30–60 s clips; 'chapter' = one whole chapter per short. */
  length: 'clips' | 'chapter';
  /** Leave out each video's title page (opening block up to the first pause). */
  skipIntro: boolean;
  /** Pack → chapter titles left out of Shorts. */
  excludedChapters: Record<string, string[]>;
  /** Where the subtitles of a short are shown: under the video, on the picture, both, or nowhere. */
  captions: ShortsCaptions;
}

export type ShortsCaptions = 'below' | 'video' | 'both' | 'off';
export const CAPTIONS_LABEL: Record<ShortsCaptions, string> = {
  below: 'Debajo del vídeo',
  video: 'Sobre el vídeo',
  both: 'En los dos sitios',
  off: 'Sin subtítulos',
};
/** The Shorts settings that change which shorts are in the feed (the subtitle place doesn't). */
export const feedKey = (s: ShortsSettings) => JSON.stringify({ ...s, captions: undefined });

export interface QuizTiming {
  /** Seconds after the file's checkpoint before the question is asked. */
  delay: number;
  /** Then wait until the narrator finishes the sentence (from the captions). */
  sentenceEnd: boolean;
}

/** When questions come up while a video or audio plays, for files where it wasn't chosen in the player. */
export type QuizPlayback = 'off' | 'end' | 'checkpoints';
const PLAYBACK_KEY = 'quizPlayback';
/** Off unless turned on (User: press a video and just watch); the `defaults.playback` of a quiz file is not used. */
export function loadQuizPlayback(): QuizPlayback {
  const v = localStorage.getItem(PLAYBACK_KEY);
  return v === 'end' || v === 'checkpoints' ? v : 'off';
}
export function saveQuizPlayback(v: QuizPlayback) {
  localStorage.setItem(PLAYBACK_KEY, v);
  changed();
}

const SHORTS_KEY = 'shortsSettings';
const TIMING_KEY = 'quizTiming';

export const SHORTS_DEFAULTS: ShortsSettings = {
  excluded: [],
  priority: {},
  clips: 12,
  quizEvery: 4,
  quizCount: 4,
  length: 'clips',
  skipIntro: true,
  excludedChapters: {},
  captions: 'below',
};
/** Quiz files put the checkpoint 1 s after the sentence that names a point, while the explanation goes on: wait a bit by default. */
export const TIMING_DEFAULTS: QuizTiming = { delay: 20, sentenceEnd: true };

function read<T extends object>(key: string, defaults: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<T> | null;
    return v && typeof v === 'object' ? { ...defaults, ...v } : { ...defaults };
  } catch {
    return { ...defaults };
  }
}

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
/** Called whenever a setting changes (same tab). Returns an unsubscribe function. */
export function onSettingsChange(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export const loadShortsSettings = () => read(SHORTS_KEY, SHORTS_DEFAULTS);
export function saveShortsSettings(s: ShortsSettings) {
  localStorage.setItem(SHORTS_KEY, JSON.stringify(s));
  changed();
}

export const loadQuizTiming = () => read(TIMING_KEY, TIMING_DEFAULTS);
export function saveQuizTiming(t: QuizTiming) {
  localStorage.setItem(TIMING_KEY, JSON.stringify(t));
  changed();
}
