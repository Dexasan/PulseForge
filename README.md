# PulseForge

An observable, dependency-light job orchestration engine that makes reliability behavior visible. PulseForge implements bounded worker concurrency, idempotent enqueueing, exponential retry with jitter, dead-letter handling, Server-Sent Event updates, and operational metrics.

![Node 24](https://img.shields.io/badge/Node-24-5FA04E) ![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF) ![License](https://img.shields.io/badge/license-MIT-b8f45f)

## Why this project exists

Queues look simple until processes crash, providers rate-limit requests, or clients repeat a timed-out command. This repository isolates those failure modes in a small codebase that is easy to inspect. The in-memory adapter keeps the demo frictionless; the architecture document shows the production Postgres/Redis boundary.

## Run it

```bash
npm start
# open http://localhost:4100
```

No install step is required on Node 24. Alternatively: `docker compose up --build`.

## Engineering highlights

- Explicit state machine: `queued → running → succeeded` or `retrying → dead`
- Idempotency keys prevent duplicate work at the API boundary
- Exponential backoff with jitter avoids retry storms
- Concurrency is bounded and observable
- SSE pushes state changes without dashboard polling
- Input size limits, allow-listed task kinds, non-root container
- Deterministic tests cover deduplication, retry, and dead-letter behavior

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and active-worker count |
| `GET` | `/api/jobs` | Jobs plus aggregate metrics |
| `POST` | `/api/jobs` | Enqueue an allow-listed job |
| `GET` | `/api/events` | Live SSE state-change stream |

See [Architecture](docs/ARCHITECTURE.md) and [Security](SECURITY.md).
