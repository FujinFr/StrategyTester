import { Injectable, Logger } from '@nestjs/common';
import type { IHealthStatus } from '../interfaces/health.interface';
import { HealthRepository } from '../repositories/health.repository';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly healthRepository: HealthRepository) {}

  /** Never throws: a database that is down is the answer, not an error of the probe. */
  async check(): Promise<IHealthStatus> {
    try {
      await this.healthRepository.ping();
      return { ok: true, db: 'up' };
    } catch (error) {
      this.logger.warn(`database ping failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, db: 'down' };
    }
  }
}
