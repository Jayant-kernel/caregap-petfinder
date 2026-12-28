# Shared Worker

[Try the hosted simulation](https://caregap-shared.jayantmcom.workers.dev/). Each campaign uses a separate SQLite Durable Object with a seven-day expiry. Use fictional data only. Keep the shelter link private and share only the donor link.

Follow the [dependency setup](../../README.md). From the repository root run `node shared/worker/build.cjs` to generate the ignored bundle and `node tests/shared-worker.cjs` for local Miniflare checks. The test creates temporary storage. Physical device testing is pending.
