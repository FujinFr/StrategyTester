// Form strings → the market part of a backtest request. Pure.
import type { MarketFieldsValue, MarketRequest } from '../types';

export function toMarketRequest(fields: MarketFieldsValue): MarketRequest {
  return {
    coin: fields.coin.trim(),
    initialCapital: Number(fields.initialCapital),
    feeBps: Number(fields.feeBps),
    beginTime: toUnixSeconds(fields.beginDate),
    endTime: toUnixSeconds(fields.endDate),
  };
}

/** "YYYY-MM-DD" is parsed as UTC midnight by the spec (date-only form), whatever the browser's zone. */
function toUnixSeconds(date: string): number {
  return Date.parse(date) / 1000;
}

/** Default values: BTC, from the epoch to today (the backend clips to the available history). */
export function defaultMarketFields(): MarketFieldsValue {
  return {
    coin: 'BTC',
    beginDate: '1970-01-01',
    endDate: new Date().toISOString().slice(0, 10), // UTC, same convention as toUnixSeconds
    initialCapital: '',
    feeBps: '',
  };
}
