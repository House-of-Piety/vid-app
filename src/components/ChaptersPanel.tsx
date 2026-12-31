import { Fragment, useEffect, useRef } from 'react';
import type { Chapter } from '../lib/chapters/types';
import { formatTime } from '../lib/chapterNav';
import { Icon } from './Icons';

interface Props {
  open: boolean;
  chapters: Chapter[];
  current: number;
  sourceLabel: string;
  /** Play all: the video that starts at each of these chapters. */
  sections?: { first: number; title: string }[];
  onPick: (i: number) => void;
  onClose: () => void;
  onVR: () => void;
}

/** Side drawer on PC, bottom sheet on phones (CSS decides). */
export function ChaptersPanel({ open, chapters, current, sourceLabel, sections, onPick, onClose, onVR }: Props) {
  const sectionAt = (i: number) => sections?.find((s) => s.first === i);
  /** Chapters are numbered inside their video. */
  const numberOf = (i: number) => i + 1 - (sections?.reduce((n, s) => (s.first <= i ? s.first : n), 0) ?? 0);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: 'center' });
    (el?.querySelector('button') ?? listRef.current?.querySelector('button'))?.focus({ preventScroll: true });
  }, [open]);

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`chapters-panel ${open ? 'open' : ''}`} aria-label="Capítulos" aria-hidden={!open} inert={!open}>
        <header>
          <div className="grab" aria-hidden="true" />
          <h2>Capítulos</h2>
          <span className="muted small">{chapters.length ? `${chapters.length} · ${sourceLabel}` : ''}</span>
          <button className="icon-btn" onClick={onVR} aria-label="Modo VR" title="Modo VR">
            <Icon name="vr" />
          </button>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar capítulos">
            <Icon name="close" />
          </button>
        </header>
        {chapters.length === 0 ? (
          <p className="muted pad">Sin capítulos</p>
        ) : (
          <ol ref={listRef}>
            {chapters.map((c, i) => (
              <Fragment key={i}>
                {sectionAt(i) && <li className="ch-section">{sectionAt(i)!.title}</li>}
                <li aria-current={i === current ? 'true' : undefined}>
                  <button onClick={() => onPick(i)}>
                    <span className="ch-num">{numberOf(i)}</span>
                    <span className="ch-title">{c.title}</span>
                    <span className="ch-time">
                      {formatTime(c.start)}
                      <small>{formatTime(c.end - c.start)}</small>
                    </span>
                  </button>
                </li>
              </Fragment>
            ))}
          </ol>
        )}
      </aside>
    </>
  );
}
