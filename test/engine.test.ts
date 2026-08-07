import test from "node:test";
import assert from "node:assert/strict";
import { JobEngine } from "../src/engine.ts";

const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise(r => setTimeout(r, 5));
};

test("deduplicates jobs using idempotency keys", () => {
  const engine = new JobEngine();
  const first = engine.enqueue({ kind: "sync", idempotencyKey: "tenant:42" });
  const second = engine.enqueue({ kind: "sync", idempotencyKey: "tenant:42" });
  assert.equal(first.id, second.id);
  assert.equal(engine.list().length, 1);
});

test("retries failures and eventually succeeds", async () => {
  const engine = new JobEngine(1, 1); let calls = 0;
  engine.register("flaky", async () => { if (++calls < 3) throw new Error("temporary"); });
  const job = engine.enqueue({ kind: "flaky", maxAttempts: 4 });
  for (let i = 0; i < 100 && job.state !== "succeeded"; i++) { await new Promise(r => setTimeout(r, 3)); await engine.tick(); }
  assert.equal(job.state, "succeeded"); assert.equal(job.attempt, 3);
});

test("moves exhausted jobs to the dead-letter state", async () => {
  const engine = new JobEngine(1, 1);
  engine.register("broken", async () => { throw new Error("permanent"); });
  const job = engine.enqueue({ kind: "broken", maxAttempts: 2 });
  for (let i = 0; i < 100 && job.state !== "dead"; i++) { await new Promise(r => setTimeout(r, 3)); await engine.tick(); }
  await waitFor(() => job.state === "dead");
  assert.equal(job.state, "dead"); assert.match(job.error!, /permanent/);
});

test("includes zero-duration jobs in average duration", () => {
  const engine = new JobEngine();
  const first = engine.enqueue({ kind: "delayed", delayMs: 60_000 });
  const second = engine.enqueue({ kind: "delayed", delayMs: 60_000 });
  first.state = "succeeded"; first.durationMs = 0;
  second.state = "succeeded"; second.durationMs = 10;
  assert.equal(engine.stats().avgDurationMs, 5);
});

test("rejects invalid worker configuration", () => {
  assert.throws(() => new JobEngine(0), /positive integer/);
  assert.throws(() => new JobEngine(1, -1), /non-negative/);
});

test("rejects invalid jobs before adding them to the queue", () => {
  const engine = new JobEngine();
  assert.throws(() => engine.enqueue({ kind: " " }), /cannot be empty/);
  assert.throws(() => engine.enqueue({ kind: "sync", maxAttempts: 0 }), /positive integer/);
  assert.throws(() => engine.enqueue({ kind: "sync", delayMs: -1 }), /non-negative/);
  assert.equal(engine.list().length, 0);
});
