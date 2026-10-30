// Spec §16, module §10: no secret → 401, wrong secret → 401, invalid body → 400,
// same signature twice → queued once. Build with buildServer() and call app.inject().
// Postgres: @testcontainers/postgresql (https://node.testcontainers.org/modules/postgresql/).
import { describe, it } from 'vitest';

describe('POST /webhooks/helius', () => {
  it.todo('rejects a request without the secret header (401)');
  it.todo('rejects a wrong secret (401)');
  it.todo('rejects an invalid payload (400)');
  it.todo('queues the same signature only once');
});
