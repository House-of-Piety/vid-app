/**
 * One pack (a study zip, a folder, a kept pack or an online pack) as a folder: its files listed by
 * type — Video, Audio, Text (PDF), Quiz, Practice — each saying what it is. Used by Library, Kept in
 * app and Online packs, so the three look the same.
 */
import { useState, type ReactNode } from 'react';
import type { MediaItem } from '../lib/media';
import { playAllItems, playAllStart, type Playlist } from '../lib/playlist';
import { Icon, type IconName } from './Icons';

export type FileType = 'video' | 'audio' | 'pdf' | 'quiz' | 'practice' | 'source';

export const TYPE_LABEL: Record<FileType, string> = {
  video: 'Vídeo',
  audio: 'Audio',
  pdf: 'Texto',
  quiz: 'Test',
  practice: 'Práctica',
  source: 'Origen',
};
const TYPE_ICON: Record<FileType, IconName> = { video: 'video', audio: 'audio', pdf: 'read', quiz: 'quiz', practice: 'practice', source: 'file' };
const TYPE_ORDER: FileType[] = ['video', 'audio', 'pdf', 'quiz', 'practice', 'source'];

export interface PackRow {
  key: string;
  type: FileType;
  title: string;
  /** Second line: format, size, what comes with it, status. */
  detail: string;
  onOpen?: () => void;
  /** 0–1 while something is happening to this row (download, copy). */
  progress?: number | null;
  /** Greyed out with this reason (e.g. "iPhone can't play MKV files."). */
  problem?: string | null;
  actions?: ReactNode;
  /** Source material (the pack's Source subfolder): listed under the Source tab. */
  source?: boolean;
  /** Listed first within its tab (e.g. the marked source PDF). */
  first?: boolean;
}

/** Home's type filter. */
export type TypeFilter = 'all' | 'video' | 'audio' | 'docs';
const DOC_TYPES: FileType[] = ['pdf', 'practice', 'source'];
export const passesFilter = (type: FileType, f: TypeFilter) =>
  f === 'all' || (f === 'docs' ? DOC_TYPES.includes(type) : type === f);

interface Props {
  title: string;
  /** Only rows of this kind (the pack is hidden when none are left). */
  filter?: TypeFilter;
  sub?: string;
  icon?: IconName;
  rows: PackRow[];
  actions?: ReactNode;
  progress?: number | null;
  open?: boolean;
}

export function PackView({ title, sub, icon = 'folder', rows: allRows, actions, progress, open = true, filter = 'all' }: Props) {
  const [tab, setTab] = useState<'study' | 'source'>('study');
  const rows = allRows.filter((r) => passesFilter(r.type, filter));
  const sources = rows.filter((r) => r.source);
  const study = rows.filter((r) => !r.source);
  const showing = sources.length && (tab === 'source' || !study.length) ? sources : study;
  const sorted = [...showing].sort(
    (a, b) => Number(!!b.first) - Number(!!a.first) || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.title.localeCompare(b.title, undefined, { numeric: true }),
  );
  if (!rows.length && filter !== 'all') return null;
  return (
    <details className="pack" open={open}>
      <summary>
        <Icon name={icon} size={18} />
        <span className="pack-title">
          <span className="pack-name">{title}</span>
          {sub && <span className="muted small">{sub}</span>}
        </span>
        {actions && (
          <span className="pack-actions" onClick={(e) => e.preventDefault()}>
            {actions}
          </span>
        )}
      </summary>
      {progress != null && (
        <span className="progress pack-progress">
          <span style={{ width: `${progress * 100}%` }} />
        </span>
      )}
      {sources.length > 0 && study.length > 0 && (
        <div className="pack-tabs" role="tablist">
          <button role="tab" aria-selected={showing === study} className={showing === study ? 'on' : ''} onClick={() => setTab('study')}>
            Estudio <span className="muted small">{study.length}</span>
          </button>
          <button role="tab" aria-selected={showing === sources} className={showing === sources ? 'on' : ''} onClick={() => setTab('source')}>
            <Icon name="file" size={14} /> Origen <span className="muted small">{sources.length}</span>
          </button>
        </div>
      )}
      <ul className="list">
        {sorted.map((r) => (
          <li key={r.key} className={`row ${r.problem ? 'disabled' : ''}`}>
            <button className="row-main" onClick={r.onOpen} disabled={!r.onOpen}>
              <span className="row-title">
                <span className={`type-chip type-${r.type}`}>
                  <Icon name={TYPE_ICON[r.type]} size={14} /> {TYPE_LABEL[r.type]}
                </span>
                <span className="row-name">{r.title}</span>
              </span>
              <span className="row-sub muted small">
                {r.detail}
                {r.problem ? ` · ${r.problem}` : ''}
              </span>
              {r.progress != null && (
                <span className="progress">
                  <span style={{ width: `${r.progress * 100}%` }} />
                </span>
              )}
            </button>
            {r.actions}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** «Reproducir todo»: a pack's videos as one long one, from the last video played. Only for packs with several. */
export function PlayAllButton({ title, media, disabled, onPlay }: { title: string; media: MediaItem[]; disabled?: boolean; onPlay: (p: Playlist, from: MediaItem) => void }) {
  const items = playAllItems(media);
  if (items.length < 2) return null;
  return (
    <button
      className="btn small-btn zip-btn"
      disabled={disabled}
      onClick={() => {
        const p = { title, items };
        onPlay(p, playAllStart(p));
      }}
      title={`Reproduce los ${items.length} seguidos, como si fueran capítulos de un solo vídeo`}
    >
      <Icon name="play" size={16} /> Reproducir todo
    </button>
  );
}

/** What travels with a media file, for the detail line. */
export function sidecarList(m: { getChaptersVtt?: unknown; getCaptionsVtt?: unknown; getPdf?: unknown; getQuizJson?: unknown }): string {
  return [m.getChaptersVtt && 'capítulos', m.getCaptionsVtt && 'subtítulos', m.getPdf && 'texto para leer', m.getQuizJson && 'test']
    .filter(Boolean)
    .join(' · ');
}
