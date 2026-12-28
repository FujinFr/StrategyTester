// Rate-limit constants shared by the root module and the @HeavyRoute decorator.
export const ONE_MINUTE_MS = 60_000;
/** Throttler applied to every route. */
export const GLOBAL_THROTTLER = 'default';
/** Stricter throttler, only on routes marked @HeavyRoute() (CPU-bound: backtests, AI parsing). */
export const HEAVY_THROTTLER = 'heavy';
/** Stricter still, on top of the heavy one: a comparison is worth up to 10 backtests. */
export const COMPARISON_THROTTLER = 'comparison';
/** Metadata key set by @HeavyRoute(). */
export const HEAVY_ROUTE_KEY = 'st:heavy-route';
/** Metadata key set by @ComparisonRoute(). */
export const COMPARISON_ROUTE_KEY = 'st:comparison-route';
