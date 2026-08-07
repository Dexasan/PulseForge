import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";

export type JobState = "queued" | "running" | "retrying" | "succeeded" | "dead";
export type Job = {
  id: string; kind: string; payload: Record<string, unknown>; state: JobState;
  attempt: number; maxAttempts: number; runAt: number; createdAt: number;
  updatedAt: number; idempotencyKey?: string; error?: string; durationMs?: number;
};

export type Handler = (payload: Record<string, unknown>, signal: AbortSignal) => Promise<void>;

export class JobEngine extends EventEmitter {
  #jobs = new Map<string, Job>();
  #keys = new Map<string, string>();
  #handlers = new Map<string, Handler>();
  #active = 0;
  #timer?: NodeJS.Timeout;
  readonly concurrency: number;
  readonly baseBackoffMs: number;

  constructor(concurrency = 3, baseBackoffMs = 600) {
    if (!Number.isInteger(concurrency) || concurrency < 1) throw new RangeError("concurrency must be a positive integer");
    if (!Number.isFinite(baseBackoffMs) || baseBackoffMs < 0) throw new RangeError("baseBackoffMs must be non-negative");
    super(); this.concurrency = concurrency; this.baseBackoffMs = baseBackoffMs;
  }

  register(kind: string, handler: Handler) { this.#handlers.set(kind, handler); }

  enqueue(input: {
    kind: string; payload?: Record<string, unknown>; maxAttempts?: number;
    delayMs?: number; idempotencyKey?: string;
  }): Job {
    const maxAttempts = input.maxAttempts ?? 4;
    const delayMs = input.delayMs ?? 0;
    if (!input.kind.trim()) throw new TypeError("kind cannot be empty");
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RangeError("maxAttempts must be a positive integer");
    if (!Number.isFinite(delayMs) || delayMs < 0) throw new RangeError("delayMs must be non-negative");
    if (input.idempotencyKey) {
      const existing = this.#keys.get(input.idempotencyKey);
      if (existing) return this.#jobs.get(existing)!;
    }
    const now = Date.now();
    const job: Job = {
      id: randomUUID(), kind: input.kind, payload: input.payload ?? {},
      state: "queued", attempt: 0, maxAttempts,
      runAt: now + delayMs, createdAt: now, updatedAt: now,
      idempotencyKey: input.idempotencyKey
    };
    this.#jobs.set(job.id, job);
    if (job.idempotencyKey) this.#keys.set(job.idempotencyKey, job.id);
    this.#emit(job);
    this.tick();
    return job;
  }

  list(): Job[] { return [...this.#jobs.values()].sort((a, b) => b.createdAt - a.createdAt); }
  stats() {
    const states = Object.fromEntries(["queued","running","retrying","succeeded","dead"].map(s => [s, 0]));
    for (const job of this.#jobs.values()) states[job.state]++;
    const completed = this.list().filter(j => j.durationMs !== undefined);
    return { total: this.#jobs.size, active: this.#active, states,
      successRate: this.#jobs.size ? Math.round(states.succeeded / this.#jobs.size * 100) : 100,
      avgDurationMs: completed.length ? Math.round(completed.reduce((n,j) => n + j.durationMs!, 0) / completed.length) : 0 };
  }

  start(intervalMs = 100) { if (!this.#timer) this.#timer = setInterval(() => this.tick(), intervalMs); }
  stop() { if (this.#timer) clearInterval(this.#timer); this.#timer = undefined; }

  async tick() {
    const ready = this.list().filter(j => ["queued","retrying"].includes(j.state) && j.runAt <= Date.now());
    for (const job of ready.slice(0, Math.max(0, this.concurrency - this.#active))) void this.#execute(job);
  }

  async #execute(job: Job) {
    const handler = this.#handlers.get(job.kind);
    if (!handler) return this.#fail(job, new Error(`No handler registered for ${job.kind}`));
    this.#active++; job.state = "running"; job.attempt++; job.updatedAt = Date.now(); this.#emit(job);
    const started = performance.now();
    try {
      await handler(job.payload, AbortSignal.timeout(10_000));
      job.state = "succeeded"; job.durationMs = Math.round(performance.now() - started);
      job.updatedAt = Date.now(); this.#emit(job);
    } catch (error) { this.#fail(job, error); }
    finally { this.#active--; this.tick(); }
  }

  #fail(job: Job, error: unknown) {
    job.error = error instanceof Error ? error.message : String(error);
    job.updatedAt = Date.now();
    if (job.attempt < job.maxAttempts) {
      job.state = "retrying";
      const exponential = this.baseBackoffMs * 2 ** Math.max(0, job.attempt - 1);
      job.runAt = Date.now() + exponential + Math.floor(Math.random() * exponential * .2);
    } else job.state = "dead";
    this.#emit(job);
  }

  #emit(job: Job) { this.emit("job", structuredClone(job)); }
}
