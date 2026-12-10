import type { FastifyBaseLogger } from 'fastify';
import type { HealthStatus } from './health.dto.js';
import type { HealthRepository } from './health.repository.js';

export class HealthService {
  constructor(
    private readonly repository: HealthRepository,
    private readonly log: FastifyBaseLogger,
  ) {}

  // never throws: a database that is down is the answer, not an error of the probe
  async check(): Promise<HealthStatus> {
    try {
      await this.repository.ping();
      return { ok: true, db: 'up' };
    } catch (error) {
      this.log.warn({ err: error }, 'health: database ping failed');
      return { ok: false, db: 'down' };
    }
  }
}
