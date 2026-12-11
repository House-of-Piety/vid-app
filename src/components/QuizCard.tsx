import { useEffect, useMemo, useRef, useState } from 'react';
import type { Grade, ItemProgress, QuizItem } from '../lib/quiz/types';
import { choiceOrder } from '../lib/quiz/session';
import { intervalLabel } from '../lib/quiz/srs';

interface Props {
  item: QuizItem;
  progress?: ItemProgress;
  /** Called once the item is answered (choice) or self-graded (flashcard). */
  onAnswered: (grade: Grade) => void;
  /** Shown after answering; the card stays until the parent moves on. */
  footer?: (state: { answered: boolean; right: boolean }) => React.ReactNode;
  meta?: React.ReactNode;
}

const GRADES: { g: Grade; label: string }[] = [
  { g: 'again', label: 'Otra vez' },
  { g: 'hard', label: 'Difícil' },
  { g: 'good', label: 'Bien' },
  { g: 'easy', label: 'Fácil' },
];

/** One flashcard or multiple-choice question. Choice options are shuffled every time a card is shown. */
export function QuizCard({ item, progress, onAnswered, footer, meta }: Props) {
  const [flipped, setFlipped] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [graded, setGraded] = useState<Grade | null>(null);
  const order = useMemo(() => (item.type === 'choice' ? choiceOrder(item.choices.length, item.shuffle) : []), [item]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFlipped(false);
    setPicked(null);
    setGraded(null);
    rootRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [item]);

  const answered = item.type === 'choice' ? picked !== null : graded !== null;
  const right = item.type === 'choice' ? picked === item.answer : graded !== 'again';
  const box = progress?.box ?? 1;

  // keyboard: 1-4 pick an option / grade, Space or Enter flips a flashcard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (item.type === 'choice' && picked === null && n >= 1 && n <= order.length) {
        e.preventDefault();
        pick(order[n - 1]);
      } else if (item.type === 'flashcard') {
        if (!flipped && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault();
          setFlipped(true);
        } else if (flipped && graded === null && n >= 1 && n <= 4) {
          e.preventDefault();
          grade(GRADES[n - 1].g);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function pick(i: number) {
    if (picked !== null || item.type !== 'choice') return;
    setPicked(i);
    onAnswered(i === item.answer ? 'good' : 'again');
  }
  function grade(g: Grade) {
    if (graded !== null) return;
    setGraded(g);
    onAnswered(g);
  }

  return (
    <div className="quiz-card" ref={rootRef}>
      {meta && <div className="quiz-meta muted small">{meta}</div>}
      {item.type === 'choice' ? (
        <>
          <p className="quiz-prompt">{item.prompt}</p>
          <div className="quiz-options" role="group" aria-label="Respuestas">
            {order.map((ci, k) => {
              const cls = picked === null ? '' : ci === item.answer ? 'right' : ci === picked ? 'wrong' : 'dim';
              return (
                <button key={ci} className={`quiz-option ${cls}`} onClick={() => pick(ci)} disabled={picked !== null} aria-keyshortcuts={String(k + 1)}>
                  <span className="quiz-key" aria-hidden="true">
                    {k + 1}
                  </span>
                  <span>{item.choices[ci]}</span>
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <p className={`quiz-verdict ${right ? 'right' : 'wrong'}`} role="status">
              <strong>{right ? 'Correcto.' : 'No exactamente.'}</strong> {item.explanation ?? (right ? '' : `Respuesta: ${item.choices[item.answer]}`)}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="quiz-prompt">{item.front}</p>
          {item.hint && !flipped && <p className="muted small">Pista: {item.hint}</p>}
          {!flipped ? (
            <button className="btn primary quiz-flip" onClick={() => setFlipped(true)}>
              Ver la respuesta
            </button>
          ) : (
            <>
              <div className="quiz-back">{item.back}</div>
              <div className="quiz-grades" role="group" aria-label="¿Qué tal te la sabías?">
                {GRADES.map(({ g, label }, k) => (
                  <button
                    key={g}
                    className={`btn quiz-grade ${g} ${graded === g ? 'on' : ''}`}
                    onClick={() => grade(g)}
                    disabled={graded !== null}
                    aria-keyshortcuts={String(k + 1)}
                  >
                    {label}
                    <span className="small muted">{intervalLabel(box, g)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {footer?.({ answered, right })}
    </div>
  );
}
