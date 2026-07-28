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

test("unregistered handlers consume an attempt and fail permanently", async () => {
  const engine = new JobEngine(1, 1);
  const job = engine.enqueue({ kind: "missing", maxAttempts: 1 });
  await waitFor(() => job.state === "dead");
  assert.equal(job.attempt, 1);
  assert.match(job.error!, /No handler registered/);
  assert.equal(engine.stats().active, 0);
});
