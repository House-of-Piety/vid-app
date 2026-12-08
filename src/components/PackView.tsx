/**
 * One pack (a study zip, a folder, a kept pack or an online pack) as a folder: its files listed by
 * type — Video, Audio, Text (PDF), Quiz, Practice — each saying what it is. Used by Library, Kept in
 * app and Online packs, so the three look the same.
 */
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icons';

export type FileType = 'video' | 'audio' | 'pdf' | 'quiz' | 'practice';

export const TYPE_LABEL: Record<FileType, string> = {
  video: 'Video',
  audio: 'Audio',
  pdf: 'Text',
  quiz: 'Quiz',
  practice: 'Practice',
};
const TYPE_ICON: Record<FileType, IconName> = { video: 'video', audio: 'audio', pdf: 'read', quiz: 'quiz', practice: 'practice' };
const TYPE_ORDER: FileType[] = ['video', 'audio', 'pdf', 'quiz', 'practice'];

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
}

interface Props {
  title: string;
  sub?: string;
  icon?: IconName;
  rows: PackRow[];
  actions?: ReactNode;
  progress?: number | null;
  open?: boolean;
}

export function PackView({ title, sub, icon = 'folder', rows, actions, progress, open = true }: Props) {
  const sorted = [...rows].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.title.localeCompare(b.title));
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

/** What travels with a media file, for the detail line. */
export function sidecarList(m: { getChaptersVtt?: unknown; getCaptionsVtt?: unknown; getPdf?: unknown; getQuizJson?: unknown }): string {
  return [m.getChaptersVtt && 'chapters', m.getCaptionsVtt && 'captions', m.getPdf && 'read-along text', m.getQuizJson && 'quiz']
    .filter(Boolean)
    .join(' · ');
}
