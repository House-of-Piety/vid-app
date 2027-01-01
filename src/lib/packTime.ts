/** Time spent per pack (seconds of playback, any file of the pack), for Home's "most / least time spent" sort. kv `packTime`. */
import { kvGet, kvSet } from './idb';
import { sourceOf } from './media';

const KV = 'packTime';
let cache: Record<string, number> | null = null;
let pending = 0;
let flushTimer: ReturnType<typeof setTimeout> | undefined;

/** The pack a file belongs to (same grouping as Kept in app). */
export const packOfFolder = (folder: string) => sourceOf(folder).pack || 'Archivos guardados';

/** "2 h 05 min" / "14 min". */
export const spent = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
};

export async function loadPackTimes(): Promise<Record<string, number>> {
  cache ??= (await kvGet<Record<string, number>>(KV).catch(() => undefined)) ?? {};
  return { ...cache };
}

export async function addPackTime(folder: string, seconds: number) {
  if (!(seconds > 0)) return;
  const t = await loadPackTimes();
  const k = packOfFolder(folder);
  cache = { ...t, [k]: (t[k] ?? 0) + seconds };
  pending += seconds;
  clearTimeout(flushTimer);
  // write at most every few seconds of playback, or soon after it stops
  if (pending >= 10) flushPackTime();
  else flushTimer = setTimeout(flushPackTime, 3000);
}

export function flushPackTime() {
  clearTimeout(flushTimer);
  pending = 0;
  if (cache) void kvSet(KV, cache).catch(() => undefined);
}
