// Pure helpers for the throttlers built by config/throttler.config.ts.
import type { ExecutionContext } from '@nestjs/common';
import { COMPARISON_ROUTE_KEY, HEAVY_ROUTE_KEY } from '../interfaces/throttle.constants';

/** True when neither the handler nor its controller carries @HeavyRoute() → skip the heavy throttler. */
export function isNotHeavyRoute(context: ExecutionContext): boolean {
  return !isMarked(context, HEAVY_ROUTE_KEY);
}

/** True when the route does not carry @ComparisonRoute() → skip the comparison throttler. */
export function isNotComparisonRoute(context: ExecutionContext): boolean {
  return !isMarked(context, COMPARISON_ROUTE_KEY);
}

function isMarked(context: ExecutionContext, key: string): boolean {
  const marked = (target: object): boolean => Reflect.getMetadata(key, target) === true;
  return marked(context.getHandler()) || marked(context.getClass());
}

/** One budget per client for ALL heavy routes (default key is per route: /backtest and /backtest/rule would each get the full limit). */
export function heavyBudgetKey(_context: ExecutionContext, tracker: string, throttlerName: string): string {
  return `${throttlerName}:${tracker}`;
}
