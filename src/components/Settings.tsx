/**
 * Settings tab: which kept packs go into Shorts and with what priority, round size and quiz frequency,
 * and when checkpoint questions are asked during playback. Stored in localStorage (lib/settings.ts).
 */
import { useEffect, useState } from 'react';
import { importedToMedia, isDocItem, listImported } from '../lib/importStore';
import { packOfFolder } from '../lib/packTime';
import {
  loadQuizTiming,
  loadShortsSettings,
  PRIORITY_LABEL,
  saveQuizTiming,
  saveShortsSettings,
  SHORTS_DEFAULTS,
  TIMING_DEFAULTS,
  type Priority,
} from '../lib/settings';
import { Icon } from './Icons';

interface Props {
  visible: boolean;
  onHelp: () => void;
  onVRSettings: () => void;
}

interface PackInfo {
  pack: string;
  /** Has at least one media file with subtitles (shorts are cut from them). */
  shorts: boolean;
}

const PRIORITIES: Priority[] = ['low', 'normal', 'high'];

export function Settings({ visible, onHelp, onVRSettings }: Props) {
  const [packs, setPacks] = useState<PackInfo[] | null>(null);
  const [shorts, setShorts] = useState(loadShortsSettings);
  const [timing, setTiming] = useState(loadQuizTiming);

  // the kept packs can change between visits
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void listImported()
      .then((items) => {
        const m = new Map<string, boolean>();
        for (const it of items) {
          if (isDocItem(it)) continue;
          const media = importedToMedia(it);
          const p = packOfFolder(media.folder);
          m.set(p, (m.get(p) ?? false) || !!media.getCaptionsVtt);
        }
        if (!cancelled) setPacks([...m].map(([pack, s]) => ({ pack, shorts: s })).sort((a, b) => a.pack.localeCompare(b.pack, 'es', { numeric: true })));
      })
      .catch(() => !cancelled && setPacks([]));
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const setS = (s: typeof shorts) => {
    setShorts(s);
    saveShortsSettings(s);
  };
  const setT = (t: typeof timing) => {
    setTiming(t);
    saveQuizTiming(t);
  };
  const included = (p: string) => !shorts.excluded.includes(p);
  const toggle = (p: string) =>
    setS({ ...shorts, excluded: included(p) ? [...shorts.excluded, p] : shorts.excluded.filter((x) => x !== p) });
  const setPriority = (p: string, pr: Priority) => {
    const priority = { ...shorts.priority };
    if (pr === 'normal') delete priority[p];
    else priority[p] = pr;
    setS({ ...shorts, priority });
  };
  const usable = (packs ?? []).filter((p) => p.shorts);

  return (
    <div className="home settings" hidden={!visible}>
      <header className="home-top">
        <h1>Ajustes</h1>
      </header>

      <section>
        <h2>Shorts</h2>
        <div className="settings-row">
          <label htmlFor="set-clips">Shorts por ronda</label>
          <select id="set-clips" className="sort-select" value={shorts.clips} onChange={(e) => setS({ ...shorts, clips: Number(e.target.value) })}>
            {[6, 8, 12, 16, 20, 30].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="settings-row">
          <label htmlFor="set-quiz-every">Pregunta de repaso</label>
          <select
            id="set-quiz-every"
            className="sort-select"
            value={shorts.quizEvery}
            onChange={(e) => setS({ ...shorts, quizEvery: Number(e.target.value) })}
          >
            {[2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                Cada {n} shorts
              </option>
            ))}
            <option value={0}>Nunca</option>
          </select>
        </div>

        <h3>Packs en los shorts</h3>
        <p className="muted small">
          Elige qué packs guardados entran en los shorts y con qué prioridad: un pack con prioridad alta sale unas cuatro veces más que uno normal; uno
          con prioridad baja, cuatro veces menos.
        </p>
        {packs === null ? (
          <p className="muted">Cargando…</p>
        ) : usable.length === 0 ? (
          <p className="muted">No hay packs guardados con subtítulos. Guarda uno (Inicio → En línea → Guardar en la app) para hacer shorts.</p>
        ) : (
          <>
            <div className="settings-quick">
              <button className="btn small-btn" onClick={() => setS({ ...shorts, excluded: shorts.excluded.filter((p) => !usable.some((u) => u.pack === p)) })}>
                Todos
              </button>
              <button className="btn small-btn" onClick={() => setS({ ...shorts, excluded: [...new Set([...shorts.excluded, ...usable.map((u) => u.pack)])] })}>
                Ninguno
              </button>
            </div>
            <ul className="settings-packs">
              {usable.map(({ pack }) => (
                <li key={pack} className={included(pack) ? '' : 'off'}>
                  <label className="settings-pack-name">
                    <input type="checkbox" checked={included(pack)} onChange={() => toggle(pack)} />
                    <span>{pack}</span>
                  </label>
                  <div className="seg" role="group" aria-label={`Prioridad de ${pack}`}>
                    {PRIORITIES.map((pr) => (
                      <button
                        key={pr}
                        className={(shorts.priority[pack] ?? 'normal') === pr ? 'on' : ''}
                        aria-pressed={(shorts.priority[pack] ?? 'normal') === pr}
                        disabled={!included(pack)}
                        onClick={() => setPriority(pack, pr)}
                      >
                        {PRIORITY_LABEL[pr]}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            {(packs ?? []).some((p) => !p.shorts) && (
              <p className="muted small">
                Sin subtítulos (no dan shorts):{' '}
                {(packs ?? [])
                  .filter((p) => !p.shorts)
                  .map((p) => p.pack)
                  .join(', ')}
              </p>
            )}
          </>
        )}
        {JSON.stringify(shorts) !== JSON.stringify(SHORTS_DEFAULTS) && (
          <button className="btn small-btn" onClick={() => setS({ ...SHORTS_DEFAULTS })}>
            Restablecer los shorts
          </button>
        )}
      </section>

      <section>
        <h2>Preguntas en los puntos de control</h2>
        <p className="muted small">
          Con «En los puntos de control» (botón de test en el reproductor), cada pregunta sale poco después de que se mencione el tema. Si sale antes de que
          se explique, retrásala aquí.
        </p>
        <div className="settings-row">
          <label htmlFor="set-delay">Retraso</label>
          <input
            id="set-delay"
            type="range"
            min={0}
            max={90}
            step={5}
            value={timing.delay}
            onChange={(e) => setT({ ...timing, delay: Number(e.target.value) })}
          />
          <output htmlFor="set-delay" className="settings-value">
            {timing.delay} s
          </output>
        </div>
        <label className="settings-check">
          <input type="checkbox" checked={timing.sentenceEnd} onChange={(e) => setT({ ...timing, sentenceEnd: e.target.checked })} />
          Esperar a que acabe la frase
        </label>
        <p className="muted small">Una pregunta nunca sale después del final de su capítulo.</p>
        {JSON.stringify(timing) !== JSON.stringify(TIMING_DEFAULTS) && (
          <button className="btn small-btn" onClick={() => setT({ ...TIMING_DEFAULTS })}>
            Restablecer ({TIMING_DEFAULTS.delay} s, al acabar la frase)
          </button>
        )}
      </section>

      <section>
        <h2>Más</h2>
        <div className="settings-quick">
          <button className="btn" onClick={onVRSettings}>
            <Icon name="vr" size={18} /> Ajustes del visor VR
          </button>
          <button className="btn" onClick={onHelp}>
            <Icon name="help" size={18} /> Ayuda
          </button>
        </div>
      </section>
    </div>
  );
}
