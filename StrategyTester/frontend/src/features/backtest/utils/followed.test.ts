import { beforeEach, expect, it } from 'vitest';
import type { TestedStrategy } from '../types';
import { followedKey, isSameFollowing, readFollowed, toFollowed, toFollowRequest, writeFollowed } from './followed';

const KEY = followedKey('u1');
const NOW = new Date('2027-01-01T10:00:00.700Z');
const tested: TestedStrategy = {
  name: 'Mine', rule: { version: 1, long: { type: 'obv' } },
  market: { coin: 'ETH', interval: '4h', initialCapital: 100, feeBps: 10, slippageBps: 5, beginTime: 0, endTime: 172_800 },
};
const one = toFollowed(tested, NOW);

beforeEach(() => localStorage.clear());

it('keeps the market without the dates nor the capital of the test, one list per user', () => {
  expect(one).toEqual({ name: 'Mine', rule: tested.rule, market: { coin: 'ETH', interval: '4h', feeBps: 10, slippageBps: 5 }, since: '2027-01-01T10:00:00.700Z' });
  expect(writeFollowed(KEY, [one])).toBe(true);
  expect(readFollowed(KEY)).toEqual([one]);
  expect(readFollowed(followedKey('u2'))).toEqual([]);
});

it('asks from a whole second', () => {
  expect(toFollowRequest(one)).toEqual({ coin: 'ETH', interval: '4h', feeBps: 10, slippageBps: 5, ruleJson: JSON.stringify(tested.rule), since: Date.UTC(2027, 0, 1, 10) / 1000 });
});

it('tells two followings apart by their signals, market and costs, not by their name or day', () => {
  expect(isSameFollowing(one, { ...one, rule: { ...one.rule, name: 'Other name' } })).toBe(true);
  for (const change of [{ coin: 'BTC' }, { interval: '1d' as const }, { feeBps: 0 }, { slippageBps: 0 }]) {
    expect(isSameFollowing(one, { ...one, market: { ...one.market, ...change } })).toBe(false);
  }
  expect(isSameFollowing(one, { ...one, rule: { version: 1, long: { type: 'atr' } } })).toBe(false);
});

it('drops what was edited by hand into something unusable', () => {
  const broken = [null, {}, { ...one, since: 'yesterday' }, { ...one, market: { ...one.market, interval: '5m' } }, { ...one, market: { ...one.market, feeBps: null } }, { ...one, rule: {} }];
  localStorage.setItem(KEY, JSON.stringify([...broken, one]));
  expect(readFollowed(KEY)).toEqual([one]);
});
