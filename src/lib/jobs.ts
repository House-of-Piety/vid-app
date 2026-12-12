/**
 * One queue for the heavy pack jobs (keep in app, save as zip, download, update): they run one after another, so
 * several packs can be tapped at once without two big copies competing for memory and storage (iPhone).
 * A queued job can be cancelled before it starts; a running one finishes.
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
  run: (progress: (label: string, p: number) => void) => Promise<void>;
}

export interface JobsState {
  running: { key: string; label: string; p: number } | null;
  queued: { key: string; label: string }[];
}

let state: JobsState = { running: null, queued: [] };
let queue: Job[] = [];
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
  try {
    await job.run((label, p) => {
      // progress callbacks can fire very often: publish at most ~every 1 % or on a label change
      const r = state.running;
      if (!r || r.key !== job.key) return;
      if (r.label === label && Math.abs(p - last) < 0.01 && p < 1) return;
      last = p;
      set({ ...state, running: { key: job.key, label, p } });
    });
  } catch {
    /* each job reports its own errors */
  } finally {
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

/** Remove a job that hasn't started yet. */
export function cancelJob(key: string) {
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

/** True while any job runs or waits (for actions that mustn't overlap them, e.g. disconnecting, clean-up). */
export const jobsBusy = () => state.running !== null || queue.length > 0;

/** Re-renders on every queue change. */
export function useJobs(): JobsState {
  return useSyncExternalStore(subscribeJobs, jobsState, jobsState);
}

/** This key's job: running (with progress), its place in the queue (1 = next), or nothing. */
export function jobOf(s: JobsState, key: string): { running: JobProgress | null; queuedAt: number } {
  const running = s.running?.key === key ? { label: s.running.label, p: s.running.p } : null;
  const i = s.queued.findIndex((q) => q.key === key);
  return { running, queuedAt: i + 1 };
}

/** For tests. */
export function resetJobs() {
  queue = [];
  set({ running: null, queued: [] });
}
