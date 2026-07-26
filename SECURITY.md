# Security policy

Report vulnerabilities privately to the repository owner.

## Controls in this demo

- The API accepts at most 64 KB per request.
- Only registered job kinds can be enqueued.
- Containers run as the unprivileged `node` user.
- Responses set `X-Content-Type-Options: nosniff`.
- Job handlers receive a ten-second deadline.

For production, add authentication, tenant authorization, encrypted payload storage, audit trails, per-tenant quotas, secret references instead of secret payloads, and an SSRF-safe outbound request policy.
