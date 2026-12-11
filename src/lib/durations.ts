/**
 * Media durations for the file lists. Keyed by NFC lower-case name + size, so the same file has the same
 * duration wherever it is listed (opened, kept, online). Measured from metadata only (a hidden media element,
 * preload="metadata"), one file at a time, and remembered in IndexedDB `kv` (`durations`).
 * Online files are never downloaded for this: they show a duration once the same file is known locally.
 */
import { useEffect, useState } from 'react';
import { kvGet, kvSet } from './idb';
import { formatTime } from './chapterNav';

const KV = 'durations';
const known = new Map<string, number>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
let loaded: Promise<void> | null = null;

export const durationKey = (name: string, size: number) => `${name.normalize('NFC').toLowerCase()}|${size}`;

function load() {
  loaded ??= kvGet<Record<string, number>>(KV)
    .then((r) => {
      for (const [k, v] of Object.entries(r ?? {})) known.set(k, v);
    })
    .catch(() => undefined);
  return loaded;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function remember(key: string, sec: number) {
  known.set(key, sec);
  listeners.forEach((f) => f());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void kvSet(KV, Object.fromEntries(known)).catch(() => undefined), 500);
}

/** Store a duration learnt elsewhere (e.g. the player after loadedmetadata). */
export function noteDuration(name: string, size: number, sec: number) {
  if (Number.isFinite(sec) && sec > 0 && known.get(durationKey(name, size)) !== sec) remember(durationKey(name, size), sec);
}

function measure(blob: Blob, video: boolean): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(video ? 'video' : 'audio');
    const url = URL.createObjectURL(blob);
    let done = false;
    const finish = (v: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 15000);
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => finish(null);
    el.src = url;
  });
}

export interface DurationSource {
  name: string;
  size: number;
  kind: 'audio' | 'video';
  /** Local file: measured if not known yet. Leave out for online files. */
  getFile?: () => Promise<Blob>;
}

const queue: DurationSource[] = [];
let running = false;
async function pump() {
  if (running) return;
  running = true;
  await load();
  while (queue.length) {
    const s = queue.shift()!;
    const key = durationKey(s.name, s.size);
    if (known.has(key) || failed.has(key) || !s.getFile) continue;
    const sec = await s
      .getFile()
      .then((b) => measure(b, s.kind === 'video'))
      .catch(() => null);
    if (sec) remember(key, sec);
    else failed.add(key);
  }
  running = false;
}

/** Durations (seconds) of the given files, filled in as they become known. */
export function useDurations(items: DurationSource[]): Map<string, number> {
  const [, tick] = useState(0);
  const sig = items.map((i) => durationKey(i.name, i.size)).join('\n');
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    void load().then(f);
    const todo = items.filter((i) => i.getFile && !known.has(durationKey(i.name, i.size)) && !failed.has(durationKey(i.name, i.size)));
    if (todo.length) {
      queue.push(...todo);
      void pump();
    }
    return () => void listeners.delete(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return known;
}

export const durationOf = (d: Map<string, number>, name: string, size: number) => d.get(durationKey(name, size));

/** "47:05" or "1:12:08"; empty when unknown. */
export const fmtDuration = (sec: number | undefined) => (sec ? formatTime(sec) : '');

/** "Video • 2:31:04 | Audio • 2:31:04" for a set of files (only the kinds present; unknown ones left out of the sum). */
export function totalsLine(d: Map<string, number>, items: { name: string; size: number; kind: string }[]): string {
  const parts: string[] = [];
  for (const kind of ['video', 'audio'] as const) {
    const of = items.filter((i) => i.kind === kind);
    if (!of.length) continue;
    const secs = of.map((i) => durationOf(d, i.name, i.size));
    const sum = secs.reduce<number>((s, v) => s + (v ?? 0), 0);
    const missing = secs.some((v) => !v);
    parts.push(`${kind === 'video' ? 'Vídeo' : 'Audio'} • ${sum ? formatTime(sum) : '…'}${missing && sum ? '+' : ''}`);
  }
  return parts.join(' | ');
}
