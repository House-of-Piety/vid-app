import { beforeEach, describe, expect, it } from 'vitest';
import { cancelJob, enqueueJob, jobOf, jobsBusy, jobsState, resetJobs } from '../src/lib/jobs';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('job queue', () => {
  beforeEach(resetJobs);

  it('runs jobs one after another in order', async () => {
    const log: string[] = [];
    const gates: Record<string, () => void> = {};
    const job = (k: string) => () =>
      new Promise<void>((res) => {
        log.push(`start ${k}`);
        gates[k] = () => {
          log.push(`end ${k}`);
          res();
        };
      });
    enqueueJob('a', 'A', job('a'));
    enqueueJob('b', 'B', job('b'));
    enqueueJob('c', 'C', job('c'));
    await tick();
    expect(log).toEqual(['start a']);
    expect(jobsState().running?.key).toBe('a');
    expect(jobOf(jobsState(), 'c').queuedAt).toBe(2);
    gates.a();
    await tick();
    await tick();
    expect(log).toEqual(['start a', 'end a', 'start b']);
    gates.b();
    await tick();
    await tick();
    gates.c();
    await tick();
    await tick();
    expect(log.at(-1)).toBe('end c');
    expect(jobsBusy()).toBe(false);
  });

  it('refuses a second job with the same key and cancels queued ones', async () => {
    let finish = () => {};
    enqueueJob('a', 'A', () => new Promise<void>((r) => (finish = r)));
    expect(enqueueJob('a', 'A', async () => {})).toBe(false);
    let ranB = false;
    enqueueJob('b', 'B', async () => {
      ranB = true;
    });
    cancelJob('b');
    expect(jobsState().queued).toEqual([]);
    finish();
    await tick();
    await tick();
    expect(ranB).toBe(false);
  });

  it('keeps going after a job fails and reports progress', async () => {
    enqueueJob('a', 'A', async () => {
      throw new Error('boom');
    });
    let seen: number | undefined;
    let finish = () => {};
    enqueueJob('b', 'B', (progress) => {
      progress('Guardando', 0.5);
      seen = jobOf(jobsState(), 'b').running?.p;
      return new Promise<void>((r) => (finish = r));
    });
    await tick();
    await tick();
    expect(seen).toBe(0.5);
    expect(jobOf(jobsState(), 'b').running?.label).toBe('Guardando');
    finish();
  });

  it('stops the running job through its signal, then runs the next one', async () => {
    let aborted = false;
    enqueueJob('a', 'A', (_progress, signal) =>
      new Promise<void>((_res, rej) =>
        signal.addEventListener('abort', () => {
          aborted = true;
          rej(new DOMException('stopped', 'AbortError'));
        }),
      ),
    );
    let ranB = false;
    enqueueJob('b', 'B', async () => {
      ranB = true;
    });
    await tick();
    expect(jobOf(jobsState(), 'a').running?.cancelling).toBe(false);
    cancelJob('a');
    expect(aborted).toBe(true);
    expect(jobOf(jobsState(), 'a').running?.cancelling).toBe(true);
    await tick();
    await tick();
    expect(ranB).toBe(true);
    expect(jobsBusy()).toBe(false);
  });
});
