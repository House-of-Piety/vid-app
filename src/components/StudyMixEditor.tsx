/** Choose the kinds of question in a Study round, how many of each, and their order (used in Study and Ajustes). */
import { useId } from 'react';
import type { QuizKind } from '../lib/quiz/types';
import { KIND_LABEL, MIX_DEFAULTS, type StudyMix } from '../lib/quiz/mix';

const COUNTS = [3, 5, 10, 15, 20, 30, 50];

interface Props {
  mix: StudyMix;
  onChange: (m: StudyMix) => void;
  /** How many of each kind the current quiz has (Study); absent in Ajustes. */
  available?: Record<QuizKind, number>;
}

export function StudyMixEditor({ mix, onChange, available }: Props) {
  const set = (i: number, patch: Partial<StudyMix['kinds'][number]>) =>
    onChange({ ...mix, kinds: mix.kinds.map((k, j) => (j === i ? { ...k, ...patch } : k)) });
  const move = (i: number, d: number) => {
    const kinds = mix.kinds.slice();
    const [k] = kinds.splice(i, 1);
    kinds.splice(i + d, 0, k);
    onChange({ ...mix, kinds });
  };
  const grouped = mix.order === 'grouped';
  const orderId = useId(); // Study and Ajustes can both be mounted

  return (
    <div className="mix-editor">
      <div className="settings-row">
        <label htmlFor={orderId}>Orden</label>
        <select id={orderId} className="sort-select" value={mix.order} onChange={(e) => onChange({ ...mix, order: e.target.value as StudyMix['order'] })}>
          <option value="mixed">Todas mezcladas</option>
          <option value="grouped">Por tipos, en este orden</option>
        </select>
      </div>
      <ul className="settings-packs mix-kinds">
        {mix.kinds.map((k, i) => (
          <li key={k.kind} className={k.on ? '' : 'off'}>
            <label className="settings-pack-name">
              <input type="checkbox" checked={k.on} onChange={(e) => set(i, { on: e.target.checked })} />
              <span>
                {grouped && k.on && <span className="muted">{mix.kinds.slice(0, i + 1).filter((x) => x.on).length}. </span>}
                {KIND_LABEL[k.kind]}
                {available && <span className="muted small"> · {available[k.kind]} en este test</span>}
              </span>
            </label>
            <select
              className="sort-select"
              aria-label={`Cuántas de ${KIND_LABEL[k.kind]} en una ronda al azar`}
              value={k.count}
              disabled={!k.on}
              onChange={(e) => set(i, { count: Number(e.target.value) })}
            >
              {COUNTS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              <option value={0}>Todas</option>
            </select>
            {grouped && (
              <span className="mix-move">
                <button className="icon-btn" aria-label={`Subir ${KIND_LABEL[k.kind]}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button className="icon-btn" aria-label={`Bajar ${KIND_LABEL[k.kind]}`} disabled={i === mix.kinds.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="muted small">
        El número es cuántas salen en una «Ronda al azar». Los tipos desmarcados no salen en ninguna ronda.
        {grouped ? ' Con «Por tipos» salen primero todas las del primer tipo, luego las del segundo, etc.' : ''}
      </p>
      {JSON.stringify(mix) !== JSON.stringify(MIX_DEFAULTS) && (
        <button className="btn small-btn" onClick={() => onChange(structuredClone(MIX_DEFAULTS))}>
          Restablecer los tipos
        </button>
      )}
    </div>
  );
}
