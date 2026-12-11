import { useEffect, useMemo, useRef, useState } from 'react';
import { PrimaryButton, VerticalAlignment, parseViewerInput, toCfgUrl, type DeviceParams } from '../profile';
import { decodeQrFromFile, qrSvg, startCameraScan } from '../qr';
import { DEFAULT_TUNE, SCREEN_PRESETS, type ScreenPreset } from '../lens';
import {
  activeProfile,
  loadConfig,
  saveActiveId,
  savePhone,
  saveScene,
  saveTunes,
  saveUserProfiles,
  tuneFor,
  type SavedProfile,
  type VRConfig,
} from '../store';
import { TUNE_PARAMS } from '../tuneParams';
import { PhonePicker } from './PhonePicker';
import { VRView } from './VRView';
import './vr.css';

const ALIGN = ['Abajo', 'Centro', 'Arriba'];
const BUTTON = ['Ninguno', 'Imán', 'Toque', 'Toque indirecto'];

function ParamsTable({ p }: { p: DeviceParams }) {
  const mm = (m: number) => `${(m * 1000).toFixed(1)} mm`;
  return (
    <table className="vr-table">
      <tbody>
        <tr><th>Fabricante / modelo</th><td>{p.vendor} · {p.model}</td></tr>
        <tr><th>Pantalla a lente</th><td>{mm(p.screenToLensDistance)}</td></tr>
        <tr><th>Distancia entre lentes</th><td>{mm(p.interLensDistance)}</td></tr>
        <tr><th>Bandeja a lente</th><td>{mm(p.trayToLensDistance)}</td></tr>
        <tr><th>Campo de visión (izq., der., abajo, arriba)</th><td>{p.leftEyeFieldOfViewAngles.map((a) => `${a.toFixed(0)}°`).join(', ')}</td></tr>
        <tr><th>Distorsión k</th><td>{p.distortionCoefficients.map((k) => k.toFixed(4)).join(', ') || 'ninguna'}</td></tr>
        <tr><th>Alineación vertical</th><td>{ALIGN[p.verticalAlignment as VerticalAlignment] ?? p.verticalAlignment}</td></tr>
        <tr><th>Botón</th><td>{BUTTON[p.primaryButton as PrimaryButton] ?? p.primaryButton}</td></tr>
      </tbody>
    </table>
  );
}

/** Viewer profiles, phone size, fine-tune, test pattern. */
export function VRSettings() {
  const [cfg, setCfg] = useState<VRConfig | null>(null);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [testPattern, setTestPattern] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const camVideo = useRef<HTMLVideoElement>(null);
  const stopScan = useRef<(() => void) | null>(null);

  useEffect(() => {
    void loadConfig().then(setCfg);
    return () => stopScan.current?.();
  }, []);

  const prof = cfg ? activeProfile(cfg) : null;
  const tune = cfg ? tuneFor(cfg) : DEFAULT_TUNE;
  const cfgUrl = useMemo(() => (prof ? toCfgUrl(prof.params) : ''), [prof]);

  if (!cfg || !prof) return null;

  const addProfile = (params: DeviceParams, note?: string) => {
    const name = `${params.vendor} ${params.model}`.trim() || 'Visor importado';
    const id = `user:${Date.now().toString(36)}`;
    const p: SavedProfile = { id, name, params };
    const profiles = [p, ...cfg.profiles];
    setCfg({ ...cfg, profiles, activeId: id });
    void saveUserProfiles(profiles);
    void saveActiveId(id);
    setMsg({ text: `«${name}» importado${note ? ` (${note})` : ''} y activado.`, kind: 'ok' });
  };

  const importText = (text: string) => {
    const r = parseViewerInput(text);
    if (r.kind === 'ok') addProfile(r.params, r.builtin ? `ajustes incluidos de ${r.builtin} para g.co/cardboard` : undefined);
    else setMsg({ text: r.message, kind: 'warn' });
  };

  const startScan = async () => {
    setMsg(null);
    setScanning(true);
    await new Promise((r) => requestAnimationFrame(r));
    try {
      stopScan.current = await startCameraScan(camVideo.current!, (text) => {
        stopScan.current?.();
        stopScan.current = null;
        setScanning(false);
        importText(text);
      });
    } catch (e) {
      setScanning(false);
      setMsg({ text: `La cámara no está disponible (${e instanceof Error ? e.message : e}). Prueba «Desde una foto».`, kind: 'warn' });
    }
  };

  const setTune = (patch: Partial<typeof tune>) => {
    const t = { ...tune, ...patch };
    const tunes = { ...cfg.tunes, [cfg.activeId]: t };
    setCfg({ ...cfg, tunes });
    void saveTunes(tunes);
  };

  const setPreset = (k: ScreenPreset) => {
    setTune({ screenWidthM: SCREEN_PRESETS[k].widthM, screenDistanceM: SCREEN_PRESETS[k].distanceM });
    const scene = { ...cfg.scene, preset: k };
    setCfg((c) => (c ? { ...c, scene } : c));
    void saveScene(scene);
  };

  if (testPattern) {
    return (
      <VRView
        source={null}
        testPattern
        onExit={() => {
          setTestPattern(false);
          void loadConfig().then(setCfg);
        }}
      />
    );
  }

  return (
    <div className="vr-settings">
      <section>
        <h2>Visor</h2>
        <ul className="vr-profiles">
          {cfg.profiles.map((p) => (
            <li key={p.id}>
              <label>
                <input
                  type="radio"
                  name="vr-profile"
                  checked={p.id === cfg.activeId}
                  onChange={() => {
                    setCfg({ ...cfg, activeId: p.id });
                    void saveActiveId(p.id);
                  }}
                />
                <span>{p.name}</span>
                {p.builtin && <small className="vr-muted"> incluido</small>}
              </label>
              {!p.builtin && (
                <span className="vr-row-actions">
                  <button
                    className="vr-link"
                    onClick={() => {
                      const name = prompt('Nombre para este visor', p.name)?.trim();
                      if (!name) return;
                      const profiles = cfg.profiles.map((x) => (x.id === p.id ? { ...x, name } : x));
                      setCfg({ ...cfg, profiles });
                      void saveUserProfiles(profiles);
                    }}
                  >
                    Cambiar nombre
                  </button>
                  <button
                    className="vr-link danger"
                    onClick={() => {
                      if (!confirm(`¿Borrar «${p.name}»?`)) return;
                      const profiles = cfg.profiles.filter((x) => x.id !== p.id);
                      const activeId = cfg.activeId === p.id ? profiles[0].id : cfg.activeId;
                      setCfg({ ...cfg, profiles, activeId });
                      void saveUserProfiles(profiles);
                      void saveActiveId(activeId);
                    }}
                  >
                    Borrar
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>

        <h3>Importa el código QR de tu visor</h3>
        <p className="vr-muted">Da los mismos ajustes de lentes que usa la app Google Cardboard. Funciona sin conexión.</p>
        <div className="vr-row">
          <button className="btn primary" onClick={startScan} disabled={scanning}>
            Escanear con la cámara
          </button>
          <button className="btn" onClick={() => photo.current?.click()}>
            Desde una foto
          </button>
          <input
            ref={photo}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const text = await decodeQrFromFile(f).catch(() => null);
              if (text) importText(text);
              else setMsg({ text: 'No se ha encontrado ningún código QR en esa imagen. Prueba una foto más cercana y nítida en la que se vea el código entero.', kind: 'warn' });
            }}
          />
        </div>
        {scanning && (
          <div className="vr-scan">
            <video ref={camVideo} playsInline muted />
            <div className="vr-scan-frame" aria-hidden="true" />
            <button
              className="btn"
              onClick={() => {
                stopScan.current?.();
                stopScan.current = null;
                setScanning(false);
              }}
            >
              Cancelar
            </button>
          </div>
        )}
        <form
          className="vr-paste"
          onSubmit={(e) => {
            e.preventDefault();
            importText(paste);
          }}
        >
          <label className="vr-field">
            <span>O pega la dirección</span>
            <input
              type="url"
              inputMode="url"
              placeholder="https://google.com/cardboard/cfg?p=…"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <button className="btn" type="submit" disabled={!paste.trim()}>
            Importar
          </button>
        </form>
        {msg && <p className={`vr-msg ${msg.kind}`}>{msg.text}</p>}

        <h3>Visor activo: {prof.name}</h3>
        <ParamsTable p={prof.params} />
        <div className="vr-row">
          <button
            className="btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(cfgUrl);
                setMsg({ text: 'Dirección del visor copiada. Pégala en el otro dispositivo.', kind: 'ok' });
              } catch {
                setShowExport(true);
              }
            }}
          >
            Copiar dirección
          </button>
          <button className="btn" onClick={() => setShowExport((s) => !s)}>
            {showExport ? 'Ocultar QR' : 'Mostrar como QR'}
          </button>
        </div>
        {showExport && (
          <div className="vr-export">
            <div className="vr-qr" dangerouslySetInnerHTML={{ __html: qrSvg(cfgUrl, 240) }} />
            <code>{cfgUrl}</code>
          </div>
        )}
      </section>

      <section>
        <h2>Pantalla del móvil</h2>
        <PhonePicker
          value={cfg.phone}
          onChange={(p) => {
            setCfg({ ...cfg, phone: p });
            void savePhone(p);
          }}
        />
      </section>

      <section>
        <h2>Ajuste fino para «{prof.name}»</h2>
        <p className="vr-muted">
          Se guarda por visor. Las gafas añaden distancia entre el ojo y la lente: si las llevas, deja «Reducir para que quepa» activado y
          baja el tamaño de la pantalla hasta que se vean los dos bordes.
        </p>
        {TUNE_PARAMS.map((p) => (
          <label key={p.key} className="vr-slider">
            <span>
              {p.label} <b>{p.format(tune[p.key])}</b>
            </span>
            <input
              type="range"
              min={p.min}
              max={p.max}
              step={p.step}
              value={tune[p.key]}
              onChange={(e) => setTune({ [p.key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <div className="vr-field">
          <span>Tamaño de pantalla</span>
          <div className="vr-seg" role="group" aria-label="Tamaño de pantalla">
            {(Object.keys(SCREEN_PRESETS) as ScreenPreset[]).map((k) => (
              <button key={k} className={cfg.scene.preset === k ? 'on' : ''} onClick={() => setPreset(k)}>
                {SCREEN_PRESETS[k].label}
              </button>
            ))}
          </div>
        </div>
        <label className="vr-check">
          <input type="checkbox" checked={tune.shrinkToFit} onChange={(e) => setTune({ shrinkToFit: e.target.checked })} />
          Reducir para que quepa (se ve la pantalla entera)
        </label>
        <div className="vr-row">
          <button className="btn primary" onClick={() => setTestPattern(true)}>
            Imagen de prueba en el visor
          </button>
          <button
            className="btn"
            onClick={() => {
              if (confirm('¿Restablecer el ajuste fino de este visor?')) setTune({ ...DEFAULT_TUNE });
            }}
          >
            Restablecer
          </button>
        </div>
      </section>
    </div>
  );
}
