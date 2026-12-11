// Spec §16, module §10: no secret → 401, wrong secret → 401, invalid body → 400,
// same signature twice → queued once. Build the app with createTestApp() and call it with supertest.
// MongoDB: @testcontainers/mongodb (https://node.testcontainers.org/modules/mongodb/).
describe('POST /api/memecoin/webhooks/helius', () => {
  it.todo('rejects a request without the secret header (401)');
  it.todo('rejects a wrong secret (401)');
  it.todo('rejects an invalid payload (400)');
  it.todo('queues the same signature only once');
});
