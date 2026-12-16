/** Quiz sidecar format `<name>.quiz.json`, version 1 (docs/QUIZ.md). */

export type PlaybackMode = 'off' | 'end' | 'checkpoints';

export interface QuizSettings {
  playback: PlaybackMode;
  mustAnswer: boolean;
}

export interface QuizChapter {
  index: number;
  title: string;
  start: number;
}

interface ItemBase {
  id: string;
  chapter: number;
  source: { start: number; end: number };
  checkpoint?: number;
  tags?: string[];
  /** Picture shown with the question (a data:image URI, resolved from the file's `images` table). */
  image?: string;
  /** What the picture shows, for screen readers (never the answer). */
  imageAlt?: string;
}

export interface FlashcardItem extends ItemBase {
  type: 'flashcard';
  front: string;
  back: string;
  hint?: string;
}

export interface ChoiceItem extends ItemBase {
  type: 'choice';
  prompt: string;
  choices: string[];
  answer: number;
  explanation?: string;
  shuffle: boolean;
}

/** Select every right option: any number may be right (none, some or all); the user picks freely and checks. */
export interface MultiItem extends ItemBase {
  type: 'multi';
  prompt: string;
  choices: string[];
  /** Indexes of the right options (may be empty). */
  answers: number[];
  explanation?: string;
  shuffle: boolean;
}

export type QuizItem = FlashcardItem | ChoiceItem | MultiItem;

/** Question kinds the user picks from in Study: true/false is a `choice` with two options Verdadero/Falso. */
export type QuizKind = 'flashcard' | 'single' | 'tf' | 'multi';

export interface Quiz {
  format: 'chapter-player-quiz';
  version: number;
  id: string;
  title: string;
  lang: string;
  media?: { name: string; duration: number };
  chapters: QuizChapter[];
  defaults: QuizSettings;
  items: QuizItem[];
}

/** Flashcard self-grade; choice answers map to Good (right) / Again (wrong). */
export type Grade = 'again' | 'hard' | 'good' | 'easy';

export interface ItemProgress {
  /** `${quizId}|${itemId}` */
  key: string;
  box: number;
  lastReview: number;
  due: number;
  seen: number;
  correct: number;
  lapses: number;
  lastAnsweredAt: number;
}
