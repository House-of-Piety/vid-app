/**
 * One queue for the heavy pack jobs (keep in app, save as zip, download, update): they run one after another, so
 * several packs can be tapped at once without two big copies competing for memory and storage (iPhone).
 * A queued job can be taken out of the queue; a running one is asked to stop through its AbortSignal
 * (downloads stop at once; steps that can't be interrupted, like saving, finish first).
 */
import { useSyncExternalStore } from 'react';

export interface JobProgress {
  label: string;
  /** 0–1 */
  p: number;
}

interface Job {
  /** One job per key at a time (a pack's path / key). */
  key: string;
  label: string;
  run: (progress: (label: string, p: number) => void, signal: AbortSignal) => Promise<void>;
}

export interface JobsState {
  running: { key: string; label: string; p: number; cancelling?: boolean } | null;
  queued: { key: string; label: string }[];
}

let state: JobsState = { running: null, queued: [] };
let queue: Job[] = [];
let controller: AbortController | null = null;
const listeners = new Set<() => void>();

function set(next: JobsState) {
  state = next;
  for (const l of listeners) l();
}

function publishQueue() {
  set({ ...state, queued: queue.map((j) => ({ key: j.key, label: j.label })) });
}

async function pump() {
  if (state.running) return;
  const job = queue.shift();
  if (!job) return;
  set({ running: { key: job.key, label: job.label, p: 0 }, queued: queue.map((j) => ({ key: j.key, label: j.label })) });
  let last = 0;
  const ctl = (controller = new AbortController());
  try {
    await job.run((label, p) => {
      // progress callbacks can fire very often: publish at most ~every 1 % or on a label change
      const r = state.running;
      if (!r || r.key !== job.key) return;
      if (r.label === label && Math.abs(p - last) < 0.01 && p < 1) return;
      last = p;
      set({ ...state, running: { ...r, label, p } });
    }, ctl.signal);
  } catch {
    /* each job reports its own errors */
  } finally {
    controller = null;
    set({ ...state, running: null });
    void pump();
  }
}

/** Add a job; false when one with the same key is already queued or running. */
export function enqueueJob(key: string, label: string, run: Job['run']): boolean {
  if (state.running?.key === key || queue.some((j) => j.key === key)) return false;
  queue.push({ key, label, run });
  publishQueue();
  void pump();
  return true;
}

/** Take a job out of the queue, or ask the running one to stop. */
export function cancelJob(key: string) {
  if (state.running?.key === key) {
    if (!state.running.cancelling) {
      controller?.abort();
      set({ ...state, running: { ...state.running, cancelling: true } });
    }
    return;
  }
  const before = queue.length;
  queue = queue.filter((j) => j.key !== key);
  if (queue.length !== before) publishQueue();
}

export function jobsState(): JobsState {
  return state;
}

export function subscribeJobs(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The job was stopped with cancelJob (its run() rejects with an AbortError). */
export const isCancelled = (e: unknown, signal?: AbortSignal) => !!signal?.aborted || (e as DOMException)?.name === 'AbortError';

/** True while any job runs or waits (for actions that mustn't overlap them, e.g. disconnecting, clean-up). */
export const jobsBusy = () => state.running !== null || queue.length > 0;

/** Re-renders on every queue change. */
export function useJobs(): JobsState {
  return useSyncExternalStore(subscribeJobs, jobsState, jobsState);
}

/** This key's job: running (with progress), its place in the queue (1 = next), or nothing. */
export function jobOf(s: JobsState, key: string): { running: (JobProgress & { cancelling: boolean }) | null; queuedAt: number } {
  const running = s.running?.key === key ? { label: s.running.label, p: s.running.p, cancelling: !!s.running.cancelling } : null;
  const i = s.queued.findIndex((q) => q.key === key);
  return { running, queuedAt: i + 1 };
}

/** For tests. */
export function resetJobs() {
  queue = [];
  controller = null;
  set({ running: null, queued: [] });
}
