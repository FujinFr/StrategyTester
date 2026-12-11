// short on purpose: a probe that hangs is as bad as one that fails
export const PING_TIMEOUT_MS = 2000;

export type IHealthStatus = { ok: true; db: 'up' } | { ok: false; db: 'down' };
