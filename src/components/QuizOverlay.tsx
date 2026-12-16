import { useState } from 'react';
import type { ItemProgress, Quiz, QuizItem } from '../lib/quiz/types';
import { progressKey } from '../lib/quiz/srs';
import { recordAnswer } from '../lib/quiz/store';
import { chapterGivesAway } from '../lib/quiz/parse';
import { QuizCard } from './QuizCard';

export interface QuizPrompt {
  items: QuizItem[];
  pos: number;
  reason: 'checkpoint' | 'end' | 'missed';
}

interface Props {
  quiz: Quiz;
  prompt: QuizPrompt;
  mustAnswer: boolean;
  progress: Map<string, ItemProgress>;
  onProgress: (p: ItemProgress) => void;
  /** Next question in this prompt. */
  onNext: () => void;
  /** Close and replay from this second (the narration that explains the item). */
  onRewind: (t: number) => void;
  /** Close and continue playback. */
  onDone: () => void;
}

const HEADING: Record<QuizPrompt['reason'], string> = {
  checkpoint: 'Pregunta rápida',
  end: 'Fin del capítulo',
  missed: 'Pendientes de cuando la pantalla estaba apagada',
};

/** A question shown over the paused video / audio cover during playback. */
export function QuizOverlay({ quiz, prompt, mustAnswer, progress, onProgress, onNext, onRewind, onDone }: Props) {
  const item = prompt.items[prompt.pos];
  const [answered, setAnswered] = useState<{ id: string; right: boolean } | null>(null);
  if (!item) return null;
  const done = answered?.id === item.id;
  const last = prompt.pos + 1 >= prompt.items.length;
  const title = quiz.chapters.find((c) => c.index === item.chapter)?.title;
  const chapter = title && chapterGivesAway(item, title) ? undefined : title;

  const go = () => {
    setAnswered(null);
    if (last) onDone();
    else onNext();
  };

  return (
    <div className="quiz-overlay" role="dialog" aria-modal="true" aria-label={HEADING[prompt.reason]}>
      <QuizCard
        item={item}
        progress={progress.get(progressKey(quiz.id, item.id))}
        meta={
          <>
            <span>
              {HEADING[prompt.reason]}
              {prompt.items.length > 1 ? ` · ${prompt.pos + 1} de ${prompt.items.length}` : ''}
            </span>
            {chapter && <span>{chapter}</span>}
          </>
        }
        onAnswered={(g) => {
          setAnswered({ id: item.id, right: g !== 'again' });
          void recordAnswer(quiz.id, item.id, g, progress.get(progressKey(quiz.id, item.id))).then(onProgress);
        }}
        footer={() => (
          <div className="quiz-actions">
            {done && answered?.right === false && (
              <button className="btn" onClick={() => onRewind(Math.max(0, item.source.start - 2))}>
                Volver a la explicación
              </button>
            )}
            {done && (
              <button className="btn primary" onClick={go} autoFocus>
                {last ? 'Continuar' : 'Siguiente pregunta'}
              </button>
            )}
            {!done && !mustAnswer && (
              <button className="btn" onClick={go}>
                Saltar
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
}
