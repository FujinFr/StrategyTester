// Options of ThrottlerModule.forRootAsync: one global limit per IP, in-memory counters (one API instance
// today). No "heavy" limit: no CPU-bound route here.
import type { ConfigService } from '@nestjs/config';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { ONE_MINUTE_MS } from '../common/interfaces/throttle.constants';
import type { Env } from './env';

export function throttlerOptions(config: ConfigService<Env, true>): ThrottlerModuleOptions {
  return [{ ttl: ONE_MINUTE_MS, limit: config.get('RATE_LIMIT_PER_MIN', { infer: true }) }];
}
