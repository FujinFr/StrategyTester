import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { GLOBAL_THROTTLER, HEAVY_THROTTLER, ONE_MINUTE_MS } from '../common/interfaces/throttle.constants';
import { heavyBudgetKey, isNotHeavyRoute } from '../common/utils/throttle.utils';
import type { Env } from './env';

/** Factory of ThrottlerModule.forRootAsync: the global limit + the stricter one of @HeavyRoute() routes. */
export function throttlerOptions(env: Env): ThrottlerModuleOptions {
  return [
    { name: GLOBAL_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.RATE_LIMIT_PER_MIN },
    { name: HEAVY_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.BACKTEST_RATE_LIMIT_PER_MIN, skipIf: isNotHeavyRoute,
      generateKey: heavyBudgetKey },
  ];
}
