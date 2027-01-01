export const ONE_MINUTE_MS = 60_000;
/** Throttler applied to every route. */
export const GLOBAL_THROTTLER = 'default';
/** Stricter throttler, only on routes marked @AsksOutside(). */
export const OUTSIDE_THROTTLER = 'outside';
/** Metadata key set by @AsksOutside(). */
export const OUTSIDE_ROUTE_KEY = 'st:outside-route';
