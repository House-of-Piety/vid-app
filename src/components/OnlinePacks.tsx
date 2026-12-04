import { useEffect, useMemo, useState } from 'react';
import { formatBytes } from '../lib/media';
import {
  clearRemoteTemp,
  downloadPack,
  listPacks,
  loadDownloaded,
  loadRemoteConfig,
  markDownloaded,
  saveRemoteConfig,
  validRepo,
  type RemoteConfig,
  type RemotePack,
} from '../lib/remote';
import { Icon } from './Icons';

interface Props {
  visible: boolean;
  /** Unpack a downloaded zip into "Kept in app". `onProgress` gets 0–1. Returns how many media files were kept. */
  keepZip: (zip: File, onProgress: (p: number) => void) => Promise<number>;
  onMessage: (m: string) => void;
}

type Busy = { path: string; phase: 'download' | 'save'; p: number };

/** "Online packs": study zips in a private GitHub repo, downloaded straight into Kept in app. */
export function OnlinePacks({ visible, keepZip, onMessage }: Props) {
  const [cfg, setCfg] = useState<RemoteConfig | null | undefined>(undefined);
  const [form, setForm] = useState<{ repo: string; token: string } | null>(null);
  const [packs, setPacks] = useState<RemotePack[] | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);

  useEffect(() => {
    void loadRemoteConfig().then((c) => setCfg(c ?? null));
    void loadDownloaded().then(setDone);
  }, []);

  async function refresh(c = cfg) {
    if (!c) return;
    setLoading(true);
    setError(null);
    try {
      setPacks(await listPacks(c));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  // List once the home screen is shown with a connected repo (only when online).
  useEffect(() => {
    if (visible && cfg && packs === null && !loading && navigator.onLine) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, cfg]);

  async function connect() {
    if (!form) return;
    const c = { repo: form.repo.trim(), token: form.token.trim() };
    if (!validRepo(c.repo)) return setError('Enter the repo as owner/name, e.g. House-of-Piety/Remote.');
    if (!c.token) return setError('Paste the token.');
    setLoading(true);
    setError(null);
    try {
      const list = await listPacks(c);
      await saveRemoteConfig(c);
      setCfg(c);
      setPacks(list);
      setForm(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function disconnect() {
    if (!confirm('Disconnect the repo and delete the token from this device? Downloaded packs stay in Kept in app.')) return;
    await saveRemoteConfig(null);
    setCfg(null);
    setPacks(null);
    setError(null);
  }

  async function get(pack: RemotePack) {
    if (!cfg) return;
    setBusy({ path: pack.path, phase: 'download', p: 0 });
    try {
      const zip = await downloadPack(cfg, pack, (p) => setBusy({ path: pack.path, phase: 'download', p }));
      setBusy({ path: pack.path, phase: 'save', p: 0 });
      const n = await keepZip(zip, (p) => setBusy({ path: pack.path, phase: 'save', p }));
      await markDownloaded(pack);
      setDone(await loadDownloaded());
      onMessage(`“${pack.name}” downloaded: ${n === 1 ? '1 file' : `${n} files`} now in Kept in app (works offline).`);
    } catch (e) {
      onMessage(`Couldn’t download “${pack.name}”: ${e instanceof Error ? e.message : e}`);
    } finally {
      await clearRemoteTemp();
      setBusy(null);
    }
  }

  const groups = useMemo(() => {
    const m = new Map<string, RemotePack[]>();
    for (const p of packs ?? []) m.set(p.folder, [...(m.get(p.folder) ?? []), p]);
    return [...m.entries()];
  }, [packs]);

  if (cfg === undefined) return null;

  return (
    <section>
      <h2>
        Online packs
        {cfg && (
          <>
            <button className="linkish small" onClick={() => void refresh()} disabled={loading || !!busy}>
              {loading ? 'Loading…' : 'Refresh'}
            </button>
            <button className="linkish small" onClick={() => void disconnect()} disabled={!!busy}>
              Disconnect
            </button>
          </>
        )}
      </h2>

      {!cfg && !form && (
        <p className="muted small">
          Download study zips from your private GitHub repo straight into the app.{' '}
          <button className="linkish small" onClick={() => setForm({ repo: 'House-of-Piety/Remote', token: '' })}>
            Connect a repo
          </button>
        </p>
      )}

      {form && (
        <form
          className="remote-form"
          onSubmit={(e) => {
            e.preventDefault();
            void connect();
          }}
        >
          <label>
            <span className="small muted">Repo (owner/name)</span>
            <input value={form.repo} onChange={(e) => setForm({ ...form, repo: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </label>
          <label>
            <span className="small muted">Access token (fine-grained, Contents: Read-only, only this repo)</span>
            <input
              type="password"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <p className="muted small">The token is stored only on this device and is sent only to api.github.com. The app never uploads anything.</p>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? 'Checking…' : 'Connect'}
            </button>
            <button className="btn" type="button" onClick={() => (setForm(null), setError(null))}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <p className="remote-error small">{error}</p>}

      {cfg && packs && packs.length === 0 && <p className="muted small">No .zip files in {cfg.repo} yet.</p>}
      {cfg && !packs && !loading && !error && <p className="muted small">Connected to {cfg.repo}. Tap Refresh to list the packs.</p>}

      {groups.map(([folder, list]) => (
        <details key={folder} open>
          <summary>
            <Icon name="cloud" size={16} /> {folder || cfg?.repo} <span className="muted small">({list.length})</span>
          </summary>
          <ul className="list">
            {list.map((p) => {
              const got = done[p.path];
              const b = busy?.path === p.path ? busy : null;
              return (
                <li key={p.path} className="row">
                  <div className="row-main">
                    <span className="row-title">{p.name.replace(/\.zip$/i, '')}</span>
                    <span className="row-sub muted small">
                      ZIP · {formatBytes(p.size)}
                      {p.parts.length > 1 ? ` · ${p.parts.length} parts` : ''}
                      {got ? (got === p.version ? ' · downloaded' : ' · updated since you downloaded it') : ''}
                    </span>
                    {b && (
                      <span className="progress">
                        <span style={{ width: `${b.p * 100}%` }} />
                      </span>
                    )}
                  </div>
                  <button
                    className="btn small-btn"
                    disabled={!!busy}
                    onClick={() => void get(p)}
                    title="Download into Kept in app (works offline afterwards)"
                  >
                    {b ? `${b.phase === 'download' ? 'Downloading' : 'Saving'} ${Math.round(b.p * 100)}%` : got === p.version ? 'Download again' : 'Download'}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </section>
  );
}
