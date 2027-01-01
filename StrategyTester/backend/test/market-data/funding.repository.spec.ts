import type { Env } from '../../src/config/env';
import { HyperliquidRequestError } from '../../src/integrations/hyperliquid/errors/hyperliquid.errors';
import type { IHyperliquidFundingRequest } from '../../src/integrations/hyperliquid/interfaces/hyperliquid.interface';
import { fundingHistory } from '../../src/integrations/hyperliquid/POST/info/funding-history';
import { MarketDataUnavailableError } from '../../src/market-data/errors/market-data.errors';
import type { IFundingRate } from '../../src/market-data/interfaces/funding.interface';
import { FundingRepository } from '../../src/market-data/repositories/funding.repository';

jest.mock('../../src/integrations/hyperliquid/POST/info/funding-history');
const mocked = fundingHistory as jest.MockedFunction<typeof fundingHistory>;

const HOUR = 3_600;
/** Hours in one page; an answer of Hyperliquid holds 500. */
const PAGE = 480;
/** Start of a page, far in the past. */
const START = 1_020 * PAGE * HOUR;
const NOW_MS = 1_100 * PAGE * HOUR * 1000;

/** What Hyperliquid would answer: one payment an hour, a few ms late. */
const hourly = async (_url: string, { startTime, endTime }: IHyperliquidFundingRequest) => {
  const payments = [];
  for (let t = Math.ceil(startTime / 3_600_000) * 3_600_000; t <= endTime && t <= Date.now(); t += 3_600_000) {
    payments.push({ time: t + 46, fundingRate: '0.0000125' });
  }
  return payments;
};

let repo: FundingRepository;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW_MS });
  mocked.mockReset();
  mocked.mockImplementation(hourly);
  repo = new FundingRepository({ HYPERLIQUID_INFO_URL: 'https://hl.test/info' } as Env);
});
afterEach(() => jest.useRealTimers());

const find = (begin: number, end: number, coin = 'BTC'): Promise<IFundingRate[]> => repo.findRates(coin, begin, end);

describe('FundingRepository.findRates', () => {
  it('gives every hour of the range once, bounds included, across two pages', async () => {
    const begin = START + (PAGE - 2) * HOUR;
    const rates = await find(begin, begin + 4 * HOUR);
    expect(rates).toEqual([0, 1, 2, 3, 4].map((h) => ({ time: begin + h * HOUR, rate: 0.0000125 })));
    expect(mocked).toHaveBeenCalledTimes(2);
  });

  it('never asks for more hours than an answer holds: a cut answer would lose payments in silence', async () => {
    await find(START, START + 3 * PAGE * HOUR);
    for (const [, { startTime, endTime }] of mocked.mock.calls) {
      expect((endTime + 1 - startTime) / 3_600_000).toBeLessThan(500);
    }
  });

  it('asks the past once, even when two reports want it at the same time', async () => {
    await Promise.all([find(START, START + HOUR), find(START + 5 * HOUR, START + 9 * HOUR)]);
    await find(START, START + HOUR);
    expect(mocked).toHaveBeenCalledTimes(1);
    await find(START, START + HOUR, 'ETH');
    expect(mocked).toHaveBeenCalledTimes(2);
  });

  it('asks again for the current page once new hours were paid', async () => {
    const now = NOW_MS / 1000;
    jest.setSystemTime(NOW_MS + 5 * HOUR * 1000 + 120_000);
    expect(await find(now, now + 5 * HOUR)).toHaveLength(6);
    await find(now, now + 5 * HOUR);
    expect(mocked).toHaveBeenCalledTimes(1);
    jest.setSystemTime(NOW_MS + 7 * HOUR * 1000 + 120_000);
    expect(await find(now, now + 7 * HOUR)).toHaveLength(8);
    expect(mocked).toHaveBeenCalledTimes(2);
  });

  it('keeps part of the Hyperliquid quota for the candles; what was read helps the next try', async () => {
    const end = START + 30 * PAGE * HOUR - HOUR;
    await expect(find(START, end)).rejects.toThrow(MarketDataUnavailableError);
    expect(mocked).toHaveBeenCalledTimes(20);
    await expect(find(START, end)).rejects.toThrow(/in a minute/);
    expect(mocked).toHaveBeenCalledTimes(20);
    jest.advanceTimersByTime(60_001);
    expect(await find(START, end)).toHaveLength(30 * PAGE);
    expect(mocked).toHaveBeenCalledTimes(30);
  });

  it('says how many times to try again when the dates are very long', async () => {
    await expect(find(START, START + 55 * PAGE * HOUR - HOUR)).rejects.toThrow(/2 more times, a minute apart/);
  });

  it('does not spend a call on dates before the first payment of Hyperliquid', async () => {
    await expect(find(Date.UTC(2022, 0, 1) / 1000, START)).rejects.toThrow('Hyperliquid has no funding history before 2023-05-12.');
    expect(mocked).not.toHaveBeenCalled();
  });

  it('does not remember a failure', async () => {
    mocked.mockRejectedValueOnce(new HyperliquidRequestError('HTTP 429'));
    await expect(find(START, START + HOUR)).rejects.toThrow(MarketDataUnavailableError);
    expect(await find(START, START + HOUR)).toHaveLength(2);
  });
});
