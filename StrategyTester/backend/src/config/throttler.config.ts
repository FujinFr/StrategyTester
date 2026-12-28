import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { COMPARISON_THROTTLER, GLOBAL_THROTTLER, HEAVY_THROTTLER, ONE_MINUTE_MS } from '../common/interfaces/throttle.constants';
import { heavyBudgetKey, isNotComparisonRoute, isNotHeavyRoute } from '../common/utils/throttle.utils';
import type { Env } from './env';

/** One comparison allowed for this many backtests: ten coins each time would use up the Hyperliquid quota of the server. */
const BACKTESTS_PER_COMPARISON = 4;

/** Factory of ThrottlerModule.forRootAsync: the global limit + the stricter ones of @HeavyRoute() and @ComparisonRoute() routes. */
export function throttlerOptions(env: Env): ThrottlerModuleOptions {
  return [
    { name: GLOBAL_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.RATE_LIMIT_PER_MIN },
    { name: HEAVY_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.BACKTEST_RATE_LIMIT_PER_MIN, skipIf: isNotHeavyRoute,
      generateKey: heavyBudgetKey },
    { name: COMPARISON_THROTTLER, ttl: ONE_MINUTE_MS, limit: Math.ceil(env.BACKTEST_RATE_LIMIT_PER_MIN / BACKTESTS_PER_COMPARISON),
      skipIf: isNotComparisonRoute },
  ];
}
