import { describe, expect, it } from 'vitest';
import type { DcaOutcome, DcaResponse } from '../types';
import { toDcaRequest, versusLumpSum } from './dca';
import { defaultMarketFields } from './market';

const market = { ...defaultMarketFields(), beginDate: '2026-01-01', endDate: '2026-02-01' };

describe('toDcaRequest', () => {
  it('sends the amount and the pace, never a starting capital', () => {
    expect(toDcaRequest({ ...market, initialCapital: 'not used' }, '150', 14)).toEqual({
      ok: true,
      request: { coin: 'BTC', interval: '1d', feeBps: 10, slippageBps: 0, beginTime: 1767225600, endTime: 1769904000, amount: 150, everyDays: 14 },
    });
  });

  it.each(['', '0', '-5', 'abc'])('refuses the amount "%s" on its own field', (amount) => {
    expect(toDcaRequest(market, amount, 7)).toEqual({ ok: false, errors: { amount: 'The amount must be above zero.' } });
  });

  it('keeps the errors of the market', () => {
    expect(toDcaRequest({ ...market, coin: '' }, '100', 7)).toEqual({ ok: false, errors: { coin: 'Asset required (e.g. BTC).' } });
  });
});

describe('versusLumpSum', () => {
  const worth = (finalValue: number) => ({ finalValue }) as DcaOutcome;
  it.each([
    [1200, 1000, 'gave 200.00 more than'], [1000, 1200.5, 'gave 200.50 less than'], [1000, 1000.001, 'gave as much as'],
  ])('%d against %d', (plan, lumpSum, expected) => {
    expect(versusLumpSum({ plan: worth(plan), lumpSum: worth(lumpSum) } as DcaResponse)).toContain(expected);
  });
});
