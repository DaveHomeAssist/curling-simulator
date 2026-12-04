import { planAiShot } from './planner.js';

function defaultCreateWorker() {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./ai.worker.js', import.meta.url), { type: 'module' });
}

// Starts an AI search and reports back through a job object the game loop
// polls each tick. With a worker the search runs in parallel with the AI's
// think pause; without one (tests, old browsers, a worker that failed) the
// job computes inline the first time the loop asks for its result.
export function createAiPlanner({ createWorker = defaultCreateWorker } = {}) {
  let worker = null;
  let workerBroken = false;
  let nextId = 1;
  const pending = new Map();

  function failAll(message) {
    workerBroken = true;
    for (const job of pending.values()) job.fallback(message);
    pending.clear();
    worker?.terminate?.();
    worker = null;
  }

  function ensureWorker() {
    if (worker || workerBroken) return worker;
    try {
      worker = createWorker();
    } catch {
      worker = null;
    }
    if (!worker) {
      workerBroken = true;
      return null;
    }
    worker.onmessage = ({ data }) => {
      const job = pending.get(data?.id);
      if (!job) return;
      pending.delete(data.id);
      if (data.error) job.fallback(data.error);
      else job.resolve(data.shot);
    };
    worker.onerror = (event) => {
      event?.preventDefault?.();
      failAll(event?.message || 'AI worker failed');
    };
    return worker;
  }

  function start(request) {
    const job = {
      id: nextId++,
      done: false,
      shot: null,
      offThread: false,
      error: null,
      resolve(shot) {
        if (job.done) return;
        job.shot = shot;
        job.done = true;
      },
      fallback(message) {
        job.error = message;
        job.offThread = false;
      },
      // Called by the loop once the think pause is over. Returns the shot, or
      // null while the worker is still searching.
      take() {
        if (job.done) return job.shot;
        if (job.offThread) return null;
        job.resolve(planAiShot(request));
        return job.shot;
      },
      cancel() {
        pending.delete(job.id);
        job.done = true;
      },
    };
    const target = ensureWorker();
    if (target) {
      job.offThread = true;
      pending.set(job.id, job);
      try {
        target.postMessage({ id: job.id, request });
      } catch (error) {
        pending.delete(job.id);
        job.fallback(String(error?.message || error));
      }
    }
    return job;
  }

  return {
    start,
    dispose() {
      for (const job of pending.values()) job.cancel();
      pending.clear();
      worker?.terminate?.();
      worker = null;
    },
  };
}
