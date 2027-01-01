/**
 * Settings tab: which kept packs go into Shorts and with what priority, round size and quiz frequency,
 * whether questions come up during playback, and when checkpoint questions are asked. Stored in localStorage (lib/settings.ts).
 */
import { useEffect, useState } from 'react';
import { importedToMedia, isDocItem, listImported } from '../lib/importStore';
import { vttToChapters } from '../lib/chapters';
import { packOfFolder } from '../lib/packTime';
import {
  loadQuizPlayback,
  loadQuizTiming,
  loadShortsSettings,
  PRIORITY_LABEL,
  saveQuizPlayback,
  saveQuizTiming,
  saveShortsSettings,
  SHORTS_DEFAULTS,
  CAPTIONS_LABEL,
  type ShortsCaptions,
  TIMING_DEFAULTS,
  type Priority,
  type QuizPlayback,
} from '../lib/settings';
import { Icon } from './Icons';
import { StudyMixEditor } from './StudyMixEditor';
import { loadMix, saveMix } from '../lib/quiz/mix';

interface Props {
  visible: boolean;
  onHelp: () => void;
  onVRSettings: () => void;
}

interface PackInfo {
  pack: string;
  /** Has at least one media file with subtitles (shorts are cut from them). */
  shorts: boolean;
  /** Chapter titles of its media with subtitles, in order, no repeats. */
  chapters: string[];
}

const PRIORITIES: Priority[] = ['low', 'normal', 'high'];

export function Settings({ visible, onHelp, onVRSettings }: Props) {
  const [packs, setPacks] = useState<PackInfo[] | null>(null);
  const [shorts, setShorts] = useState(loadShortsSettings);
  const [timing, setTiming] = useState(loadQuizTiming);
  const [playback, setPlayback] = useState(loadQuizPlayback);
  const [mix, setMix] = useState(loadMix);
  // Study can change it too
  useEffect(() => {
    if (visible) setMix(loadMix());
  }, [visible]);
  /** Pack whose chapter list is open. */
  const [openPack, setOpenPack] = useState<string | null>(null);

  // the kept packs can change between visits
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void listImported()
      .then(async (items) => {
        const m = new Map<string, PackInfo>();
        const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
        for (const it of sorted) {
          if (isDocItem(it)) continue;
          const media = importedToMedia(it);
          const p = packOfFolder(media.folder);
          const info = m.get(p) ?? { pack: p, shorts: false, chapters: [] };
          m.set(p, info);
          if (!media.getCaptionsVtt) continue;
          info.shorts = true;
          if (media.getChaptersVtt) {
            const titles = vttToChapters(await (await media.getChaptersVtt()).text().catch(() => '')).map((c) => c.title);
            for (const t of titles) if (!info.chapters.includes(t)) info.chapters.push(t);
          }
        }
        if (!cancelled) setPacks([...m.values()].sort((a, b) => a.pack.localeCompare(b.pack, 'es', { numeric: true })));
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
  const offChapters = (p: string) => shorts.excludedChapters[p] ?? [];
  const setOffChapters = (p: string, titles: string[]) => {
    const excludedChapters = { ...shorts.excludedChapters };
    if (titles.length) excludedChapters[p] = titles;
    else delete excludedChapters[p];
    setS({ ...shorts, excludedChapters });
  };
  const toggleChapter = (p: string, t: string) =>
    setOffChapters(p, offChapters(p).includes(t) ? offChapters(p).filter((x) => x !== t) : [...offChapters(p), t]);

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
        <div className="settings-row">
          <label htmlFor="set-quiz-count">Preguntas en cada repaso</label>
          <select
            id="set-quiz-count"
            className="sort-select"
            value={shorts.quizCount}
            disabled={shorts.quizEvery === 0}
            onChange={(e) => setS({ ...shorts, quizCount: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div className="settings-row">
          <label htmlFor="set-length">Duración de cada short</label>
          <select
            id="set-length"
            className="sort-select"
            value={shorts.length}
            onChange={(e) => setS({ ...shorts, length: e.target.value as 'clips' | 'chapter' })}
          >
            <option value="clips">30–60 segundos</option>
            <option value="chapter">Un capítulo entero</option>
          </select>
        </div>
        <div className="settings-row">
          <label htmlFor="set-captions">Dónde se ven los subtítulos</label>
          <select
            id="set-captions"
            className="sort-select"
            value={shorts.captions}
            onChange={(e) => setS({ ...shorts, captions: e.target.value as ShortsCaptions })}
          >
            {(Object.keys(CAPTIONS_LABEL) as ShortsCaptions[]).map((k) => (
              <option key={k} value={k}>
                {CAPTIONS_LABEL[k]}
              </option>
            ))}
          </select>
        </div>
        <label className="settings-check">
          <input type="checkbox" checked={shorts.skipIntro} onChange={(e) => setS({ ...shorts, skipIntro: e.target.checked })} />
          Saltar la portada (título, índice y créditos al principio de cada vídeo)
        </label>

        <h3>Packs en los shorts</h3>
        <p className="muted small">
          Elige qué packs guardados entran en los shorts y con qué prioridad: un pack con prioridad alta sale unas cuatro veces más que uno normal; uno
          con prioridad baja, cuatro veces menos. En «Capítulos» eliges qué capítulos de cada pack salen.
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
              {usable.map(({ pack, chapters }) => (
                <li key={pack} className={included(pack) ? '' : 'off'}>
                  <label className="settings-pack-name">
                    <input type="checkbox" checked={included(pack)} onChange={() => toggle(pack)} />
                    <span>{pack}</span>
                  </label>
                  {chapters.length > 0 && (
                    <button
                      className="btn small-btn settings-ch-btn"
                      aria-expanded={openPack === pack}
                      disabled={!included(pack)}
                      onClick={() => setOpenPack(openPack === pack ? null : pack)}
                    >
                      Capítulos {chapters.length - chapters.filter((t) => offChapters(pack).includes(t)).length}/{chapters.length}
                    </button>
                  )}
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
                  {openPack === pack && included(pack) && (
                    <div className="settings-chapters">
                      <div className="settings-quick">
                        <button className="btn small-btn" onClick={() => setOffChapters(pack, [])}>
                          Todos
                        </button>
                        <button className="btn small-btn" onClick={() => setOffChapters(pack, [...chapters])}>
                          Ninguno
                        </button>
                      </div>
                      {chapters.map((t, i) => (
                        <label key={t} className="settings-check">
                          <input type="checkbox" checked={!offChapters(pack).includes(t)} onChange={() => toggleChapter(pack, t)} />
                          <span>
                            {i + 1}. {t}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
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
        <h2>Estudiar: tipos de pregunta</h2>
        <p className="muted small">Qué tipos de pregunta salen al estudiar un test, cuántas de cada uno y en qué orden. También se cambia desde la pantalla Estudiar.</p>
        <StudyMixEditor
          mix={mix}
          onChange={(m) => {
            setMix(m);
            saveMix(m);
          }}
        />
      </section>

      <section>
        <h2>Preguntas durante la reproducción</h2>
        <p className="muted small">
          Por defecto los vídeos y audios se reproducen sin preguntas. Lo que elijas aquí vale para todos; con el botón de test del reproductor puedes
          cambiarlo en uno concreto.
        </p>
        <div className="settings-row">
          <label htmlFor="set-playback">Cuándo preguntar</label>
          <select
            id="set-playback"
            className="sort-select"
            value={playback}
            onChange={(e) => {
              setPlayback(e.target.value as QuizPlayback);
              saveQuizPlayback(e.target.value as QuizPlayback);
            }}
          >
            <option value="off">No preguntar</option>
            <option value="end">Al final de cada capítulo</option>
            <option value="checkpoints">En los puntos de control</option>
          </select>
        </div>
        <h3>Puntos de control</h3>
        <p className="muted small">
          Con «En los puntos de control», cada pregunta sale poco después de que se mencione el tema. Si sale antes de que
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
