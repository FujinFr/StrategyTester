// The strategies the user follows from a given instant, kept in this browser. Only what to compute is kept: the figures are read again each time.
import { CANDLE_INTERVALS, type FollowedMarket, type FollowRequest, type Rule, type TestedStrategy } from '../types';
import { readList, writeList } from './browser-list';
import { isObject, isRule, isSameRule } from './rule-text';

export interface Followed {
  name: string;
  rule: Rule;
  market: FollowedMarket;
  /** ISO 8601, UTC. */
  since: string;
}

/** Each one is a backtest every few minutes, out of the ten a minute that the backend accepts. */
export const MAX_FOLLOWED = 5;

/** One list per user: a browser may be shared. */
export function followedKey(userId: string): string {
  return `st.followed.${userId}`;
}

export function readFollowed(key: string): Followed[] {
  return readList(key, isFollowed, MAX_FOLLOWED);
}

export function writeFollowed(key: string, followed: readonly Followed[]): boolean {
  return writeList(key, followed);
}

export function toFollowed({ name, rule, market: { coin, interval, feeBps, slippageBps } }: TestedStrategy, now: Date): Followed {
  return { name, rule, market: { coin, interval, feeBps, slippageBps }, since: now.toISOString() };
}

export function toFollowRequest({ rule, market, since }: Followed): FollowRequest {
  return { ...market, ruleJson: JSON.stringify(rule), since: Math.floor(Date.parse(since) / 1000) };
}

/** The same signals on the same market, at the same costs: following it twice would show the same thing. */
export function isSameFollowing(a: Pick<Followed, 'rule' | 'market'>, b: Pick<Followed, 'rule' | 'market'>): boolean {
  return isSameRule(a.rule, b.rule) && a.market.coin === b.market.coin && a.market.interval === b.market.interval
    && COSTS.every((cost) => a.market[cost] === b.market[cost]);
}

const COSTS = ['feeBps', 'slippageBps'] as const satisfies readonly (keyof FollowedMarket)[];

function isFollowed(value: unknown): value is Followed {
  return isObject(value) && typeof value.name === 'string' && isRule(value.rule) && isFollowedMarket(value.market)
    && typeof value.since === 'string' && !Number.isNaN(Date.parse(value.since));
}

function isFollowedMarket(value: unknown): boolean {
  return isObject(value) && typeof value.coin === 'string' && CANDLE_INTERVALS.some((interval) => interval === value.interval)
    && COSTS.every((cost) => Number.isFinite(value[cost]));
}
