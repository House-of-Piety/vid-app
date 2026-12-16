import { useEffect, useMemo, useState } from 'react';
import type { Grade, ItemProgress, Quiz, QuizItem } from '../lib/quiz/types';
import { type RoundKind } from '../lib/quiz/session';
import { answerOf, chapterGivesAway, kindOf, questionOf } from '../lib/quiz/parse';
import { countKinds, loadMix, orderByMix, randomRound, randomRoundSize, saveMix, type StudyMix } from '../lib/quiz/mix';
import { StudyMixEditor } from './StudyMixEditor';
import { isDue, progressKey } from '../lib/quiz/srs';
import { loadProgress, recordAnswer } from '../lib/quiz/store';
import { formatTime } from '../lib/chapterNav';
import { QuizCard } from './QuizCard';
import { Icon } from './Icons';

interface Props {
  quiz: Quiz;
  warnings?: string[];
  onClose: () => void;
  /** Open the media at a time ("Watch this part"); absent when the media isn't available. */
  onWatch?: (t: number) => void;
}

interface Round {
  items: QuizItem[];
  pos: number;
  results: boolean[];
}


export function Study({ quiz, warnings, onClose, onWatch }: Props) {
  const [progress, setProgress] = useState<Map<string, ItemProgress>>(new Map());
  const [chapter, setChapter] = useState(0); // 0 = all
  const [mix, setMixState] = useState<StudyMix>(loadMix);
  const setMix = (m: StudyMix) => {
    setMixState(m);
    saveMix(m);
  };
  const [round, setRound] = useState<Round | null>(null);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    void loadProgress(quiz.id).then(setProgress);
  }, [quiz.id]);

  const keyOf = (it: QuizItem) => progressKey(quiz.id, it.id);
  const inChapter = useMemo(() => quiz.items.filter((it) => !chapter || it.chapter === chapter), [quiz.items, chapter]);
  // only the kinds of question that are switched on
  const pool = useMemo(() => {
    const on = new Set(mix.kinds.filter((k) => k.on).map((k) => k.kind));
    return inChapter.filter((it) => on.has(kindOf(it)));
  }, [inChapter, mix]);
  const randomSize = randomRoundSize(inChapter, mix);
  const now = Date.now();
  const due = pool.filter((it) => isDue(progress.get(keyOf(it)), now)).length;
  const missed = pool.filter((it) => (progress.get(keyOf(it))?.lapses ?? 0) > 0 && (progress.get(keyOf(it))?.box ?? 1) <= 2);
  const learned = pool.filter((it) => (progress.get(keyOf(it))?.box ?? 1) >= 3).length;
  const chTitle = (n: number) => quiz.chapters.find((c) => c.index === n)?.title ?? `Capítulo ${n}`;

  function start(kind: RoundKind | 'missed') {
    const now = Date.now();
    const items =
      kind === 'mixed'
        ? randomRound(inChapter, mix, progress, { now, keyOf })
        : orderByMix(kind === 'missed' ? missed : kind === 'due' ? pool.filter((it) => isDue(progress.get(keyOf(it)), now)) : pool, mix);
    if (!items.length) return;
    setAnswered(false);
    setRound({ items, pos: 0, results: [] });
  }

  async function onAnswered(it: QuizItem, g: Grade) {
    setAnswered(true);
    const key = keyOf(it);
    const next = await recordAnswer(quiz.id, it.id, g, progress.get(key));
    setProgress((m) => new Map(m).set(key, next));
    setRound((r) => (r ? { ...r, results: [...r.results, g !== 'again'] } : r));
  }

  function next() {
    setAnswered(false);
    setRound((r) => (r ? { ...r, pos: r.pos + 1 } : r));
  }

  const cur = round && round.pos < round.items.length ? round.items[round.pos] : null;

  return (
    <div className="page study">
      <header className="page-top">
        <button className="icon-btn" onClick={round ? () => setRound(null) : onClose} aria-label={round ? 'Terminar la ronda' : 'Volver'}>
          <Icon name={round ? 'close' : 'back'} />
        </button>
        <h1 title={quiz.title}>Estudiar · {quiz.title}</h1>
      </header>

      {!round && (
        <>
          <section className="study-stats">
            <div>
              <strong>{pool.length}</strong>
              <span className="muted small">preguntas</span>
            </div>
            <div>
              <strong>{due}</strong>
              <span className="muted small">para repasar</span>
            </div>
            <div>
              <strong>{learned}</strong>
              <span className="muted small">aprendidas</span>
            </div>
          </section>

          <section className="study-controls">
            <label>
              <span className="muted small">Capítulo</span>
              <select value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
                <option value={0}>Todos los capítulos</option>
                {quiz.chapters.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.index}. {c.title}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <details className="study-mix">
            <summary>
              Tipos de pregunta ·{' '}
              <span className="muted small">
                {mix.kinds.filter((k) => k.on).length === 4 ? 'todos' : mix.kinds.filter((k) => k.on).length + ' de 4'}
                {mix.order === 'grouped' ? ', por tipos' : ', mezcladas'}
              </span>
            </summary>
            <StudyMixEditor mix={mix} onChange={setMix} available={countKinds(inChapter)} />
          </details>

          <section className="study-start">
            <button className="btn primary" onClick={() => start('mixed')} disabled={!randomSize}>
              Ronda al azar ({randomSize})
            </button>
            <button className="btn" onClick={() => start('due')} disabled={!due}>
              Para repasar ({due})
            </button>
            <button className="btn" onClick={() => start('all')}>
              Todas, mezcladas ({pool.length})
            </button>
            <button className="btn" onClick={() => start('missed')} disabled={!missed.length}>
              Fallos ({missed.length})
            </button>
          </section>
          <p className="muted small">
            Cada ronda elige preguntas nuevas al azar y mezcla las preguntas y sus respuestas. Las que toca repasar o que
            fallaste salen más a menudo.
          </p>
          {warnings?.map((w) => (
            <p key={w} className="muted small">
              {w}
            </p>
          ))}
        </>
      )}

      {round && (
        <div className="study-round">
          <div className="quiz-dots" aria-label={`Pregunta ${Math.min(round.pos + 1, round.items.length)} de ${round.items.length}`}>
            {round.items.map((it, i) => (
              <i key={it.id} className={i < round.results.length ? (round.results[i] ? 'ok' : 'bad') : i === round.pos ? 'cur' : ''} />
            ))}
          </div>
          {cur ? (
            <QuizCard
              item={cur}
              progress={progress.get(keyOf(cur))}
              onAnswered={(g) => void onAnswered(cur, g)}
              meta={
                <>
                  <span>
                    {round.pos + 1} de {round.items.length}
                  </span>
                  <span>{chapterGivesAway(cur, chTitle(cur.chapter)) ? `Capítulo ${cur.chapter}` : chTitle(cur.chapter)}</span>
                </>
              }
              footer={({ answered: a }) => (
                <div className="quiz-actions">
                  {onWatch && (
                    <button className="btn" onClick={() => onWatch(Math.max(0, cur.source.start - 2))}>
                      <Icon name="play" size={18} /> Ver esta parte ({formatTime(cur.source.start)})
                    </button>
                  )}
                  {a && answered && (
                    <button className="btn primary" onClick={next} autoFocus>
                      {round.pos + 1 < round.items.length ? 'Siguiente' : 'Ver el resultado'}
                    </button>
                  )}
                </div>
              )}
            />
          ) : (
            <div className="quiz-card">
              <p className="quiz-score">
                {round.results.filter(Boolean).length} / {round.items.length}
              </p>
              {round.results.some((r) => !r) ? (
                <>
                  <p className="muted">Para repasar:</p>
                  <ul className="quiz-review">
                    {round.items
                      .filter((_, i) => !round.results[i])
                      .map((it) => (
                        <li key={it.id}>
                          {questionOf(it)}
                          <span className="muted small">{answerOf(it)}</span>
                        </li>
                      ))}
                  </ul>
                </>
              ) : (
                <p className="muted">Todo bien. La próxima ronda trae otras preguntas.</p>
              )}
              <div className="quiz-actions">
                <button className="btn primary" onClick={() => start('mixed')}>
                  Nueva ronda al azar
                </button>
                {round.results.some((r) => !r) && (
                  <button
                    className="btn"
                    onClick={() => {
                      setAnswered(false);
                      setRound({ items: orderByMix(round.items.filter((_, i) => !round.results[i]), mix), pos: 0, results: [] });
                    }}
                  >
                    Repetir las que fallé
                  </button>
                )}
                <button className="btn" onClick={() => setRound(null)}>
                  Hecho
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
