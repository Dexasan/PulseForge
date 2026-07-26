# Architecture

## Execution model

The engine owns job state and a registry of handlers. An enqueue operation checks the idempotency index before allocating a job. The scheduler selects due jobs while respecting the concurrency ceiling. Each attempt receives a deadline-bound `AbortSignal`.

```mermaid
flowchart LR
  API[HTTP API] -->|idempotency key| Q[(Job store)]
  Q --> S[Due-job scheduler]
  S --> W[Bounded workers]
  W -->|success| C[Succeeded]
  W -->|transient failure| R[Backoff + jitter]
  R --> S
  W -->|attempts exhausted| D[Dead-letter state]
  Q --> E[SSE event stream]
  E --> UI[Operations dashboard]
```

## Production evolution

The `JobEngine` API is deliberately storage-agnostic. A production adapter would use PostgreSQL row locks with `FOR UPDATE SKIP LOCKED`, a unique constraint on idempotency keys, leases for crash recovery, and an append-only attempt table. Redis can accelerate due-job notification, but PostgreSQL remains the source of truth.

## Reliability decisions

- At-least-once delivery is explicit; handlers must be idempotent.
- Jitter reduces synchronized retries when a provider recovers.
- Dead-letter state preserves evidence rather than silently dropping work.
- Bounded concurrency provides backpressure.
- Event delivery is observational and may be lossy; job state is authoritative.
