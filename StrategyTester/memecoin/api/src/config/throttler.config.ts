// Options of ThrottlerModule.forRootAsync: a global limit per IP, and a stricter one for the routes marked @AsksOutside().
// In-memory counters (one API instance today). No "heavy" limit: no CPU-bound route here.
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { GLOBAL_THROTTLER, ONE_MINUTE_MS, OUTSIDE_ROUTE_KEY, OUTSIDE_THROTTLER } from '../common/interfaces/throttle.constants';
import type { Env } from './env';

export function throttlerOptions(config: ConfigService<Env, true>): ThrottlerModuleOptions {
  return [
    { name: GLOBAL_THROTTLER, ttl: ONE_MINUTE_MS, limit: config.get('RATE_LIMIT_PER_MIN', { infer: true }) },
    { name: OUTSIDE_THROTTLER, ttl: ONE_MINUTE_MS, limit: config.get('OUTSIDE_RATE_LIMIT_PER_MIN', { infer: true }), skipIf: staysInside },
  ];
}

function staysInside(context: ExecutionContext): boolean {
  return Reflect.getMetadata(OUTSIDE_ROUTE_KEY, context.getHandler()) !== true;
}
