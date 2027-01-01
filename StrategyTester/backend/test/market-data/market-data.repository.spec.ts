import { candleSnapshot } from '../../src/integrations/hyperliquid/POST/info/candle-snapshot';
import { HyperliquidRequestError } from '../../src/integrations/hyperliquid/errors/hyperliquid.errors';
import type { IHyperliquidCandle } from '../../src/integrations/hyperliquid/interfaces/hyperliquid.interface';
import { meta } from '../../src/integrations/hyperliquid/POST/info/meta';
import { MarketDataRequestError, MarketDataUnavailableError } from '../../src/market-data/errors/market-data.errors';
import type { Env } from '../../src/config/env';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';

jest.mock('../../src/integrations/hyperliquid/POST/info/candle-snapshot');
jest.mock('../../src/integrations/hyperliquid/POST/info/meta');
const mocked = candleSnapshot as jest.MockedFunction<typeof candleSnapshot>;
const mockedMeta = meta as jest.MockedFunction<typeof meta>;

const DAY = 86_400;
const day = (n: number): IHyperliquidCandle => ({
  t: n * DAY * 1000, T: (n + 1) * DAY * 1000 - 1, s: 'BTC', i: '1d',
  o: '1', h: '2', l: '0.5', c: '1.5', v: '10', n: 1,
});
const INFO_URL = 'https://hl.test/info';
let repo: MarketDataRepository;

beforeEach(() => {
  repo = new MarketDataRepository({ HYPERLIQUID_INFO_URL: INFO_URL } as Env); // fresh coin-list cache
  mocked.mockReset();
  mocked.mockResolvedValue([]); // default: nothing more to read
  mockedMeta.mockReset();
  mockedMeta.mockResolvedValue(['BTC', 'ETH']);
});

describe('MarketDataRepository.findCandles (Hyperliquid)', () => {
  it('asks the requested interval and keeps paginating on the interval length (1h)', async () => {
    const HOUR = 3_600;
    const hour = (n: number): IHyperliquidCandle => ({ ...day(0), t: n * HOUR * 1000, T: (n + 1) * HOUR * 1000 - 1, i: '1h' });
    mocked.mockResolvedValueOnce([hour(1000), hour(1001)]).mockResolvedValueOnce([hour(1002), hour(1003)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1h', begin: 1000 * HOUR, end: 1003 * HOUR });
    expect(mocked.mock.calls[0]![1].interval).toBe('1h');
    // a 1-day step would stop after page 1 (1001 h + 24 h > end) and lose 1002 h and 1003 h
    expect(mocked).toHaveBeenCalledTimes(2);
    expect(out.map((c) => c.time)).toEqual([1000, 1001, 1002, 1003].map((n) => n * HOUR));
  });

  it('asks 1d candles of the coin, window converted to ms, and returns seconds', async () => {
    mocked.mockResolvedValueOnce([day(100), day(101)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 101 * DAY });
    expect(mocked).toHaveBeenCalledWith(INFO_URL, {
      coin: 'BTC', interval: '1d', startTime: 100 * DAY * 1000, endTime: 101 * DAY * 1000,
    });
    expect(out).toEqual([
      { time: 100 * DAY, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 },
      { time: 101 * DAY, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 },
    ]);
  });

  it('paginates: next page starts after the last candle, until the window is covered', async () => {
    mocked.mockResolvedValueOnce([day(100), day(101)]).mockResolvedValueOnce([day(102), day(103)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 103 * DAY });
    expect(mocked).toHaveBeenCalledTimes(2);
    expect(mocked.mock.calls[1]![1].startTime).toBe(day(101).t + 1);
    expect(out.map((c) => c.time)).toEqual([100, 101, 102, 103].map((n) => n * DAY));
  });

  it('stops on an empty page', async () => {
    mocked.mockResolvedValueOnce([day(100)]).mockResolvedValueOnce([]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 200 * DAY });
    expect(out).toHaveLength(1);
  });

  it('stops when a page makes no progress (no infinite loop)', async () => {
    mocked.mockResolvedValue([day(100)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 900 * DAY });
    expect(mocked).toHaveBeenCalledTimes(2);
    expect(out).toHaveLength(1);
  });

  it('returns ascending, de-duplicated candles from overlapping / unsorted pages', async () => {
    mocked.mockResolvedValueOnce([day(102), day(100), day(101)]).mockResolvedValueOnce([day(102), day(103)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 103 * DAY });
    expect(mocked.mock.calls[1]![1].startTime).toBe(day(102).t + 1); // cursor = max t, not last element
    expect(out.map((c) => c.time)).toEqual([100, 101, 102, 103].map((n) => n * DAY));
  });

  it('is bounded: hitting the page cap is an error, not a truncated history', async () => {
    let n = 0;
    mocked.mockImplementation(async () => [day(100 + n++)]);
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 1e9 }))
      .rejects.toBeInstanceOf(MarketDataUnavailableError);
    expect(mocked.mock.calls.length).toBeLessThanOrEqual(50);
  });

  it('rejects (no partial result) when a later page fails', async () => {
    mocked.mockResolvedValueOnce([day(100)]).mockRejectedValueOnce(new HyperliquidRequestError('down'));
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 900 * DAY }))
      .rejects.toBeInstanceOf(MarketDataUnavailableError);
  });

  it('close time === now is dropped, now - 1 is kept', async () => {
    jest.useFakeTimers().setSystemTime(1_000_000_000_000);
    try {
      mocked.mockResolvedValueOnce([
        { ...day(100), T: 1_000_000_000_000 - 1 },
        { ...day(101), T: 1_000_000_000_000 },
      ]);
      const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 101 * DAY });
      expect(out.map((c) => c.time)).toEqual([100 * DAY]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('drops a candle that is not closed yet (here the only one → empty window, 400)', async () => {
    const open = { ...day(100), T: Date.now() + 3_600_000 };
    mocked.mockResolvedValueOnce([open]);
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 101 * DAY }))
      .rejects.toBeInstanceOf(MarketDataRequestError);
  });

  it('keeps only candles inside [begin, end]', async () => {
    mocked.mockResolvedValueOnce([day(99), day(100), day(102)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 101 * DAY });
    expect(out.map((c) => c.time)).toEqual([100 * DAY]);
  });

  it('translates a Hyperliquid failure into MarketDataUnavailableError (503)', async () => {
    mocked.mockRejectedValueOnce(new HyperliquidRequestError('down'));
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 0, end: 10 })).rejects.toBeInstanceOf(MarketDataUnavailableError);
  });
});

describe('MarketDataRepository.findCandles — edge cases (07/12/2026)', () => {
  it('unknown coin → MarketDataRequestError (400), candles never asked', async () => {
    const err = await repo.findCandles({ coin: 'NOPE', interval: '1d', begin: 100 * DAY, end: 101 * DAY }).catch((e) => e);
    expect(err).toBeInstanceOf(MarketDataRequestError);
    expect(err.message).toContain('NOPE');
    expect(mocked).not.toHaveBeenCalled();
  });

  it('the coin list is fetched once and cached across calls', async () => {
    mocked.mockResolvedValue([day(100)]);
    await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 100 * DAY });
    await repo.findCandles({ coin: 'ETH', interval: '1d', begin: 100 * DAY, end: 100 * DAY });
    expect(mockedMeta).toHaveBeenCalledTimes(1);
    expect(mockedMeta).toHaveBeenCalledWith(INFO_URL);
  });

  it('the coin list expires after an hour', async () => {
    jest.useFakeTimers().setSystemTime(1_000_000_000_000);
    try {
      mocked.mockResolvedValue([day(100)]);
      await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 100 * DAY });
      jest.setSystemTime(1_000_000_000_000 + 3_600_001);
      await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 100 * DAY });
      expect(mockedMeta).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('coin list unavailable → MarketDataUnavailableError (503), and the failure is not cached', async () => {
    mockedMeta.mockRejectedValueOnce(new HyperliquidRequestError('down'));
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 100 * DAY }))
      .rejects.toBeInstanceOf(MarketDataUnavailableError);
    mocked.mockResolvedValue([day(100)]);
    await expect(repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 100 * DAY })).resolves.toHaveLength(1);
  });

  it('empty window → MarketDataRequestError (400) naming coin and interval', async () => {
    const err = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 110 * DAY }).catch((e) => e);
    expect(err).toBeInstanceOf(MarketDataRequestError);
    expect(err.message).toMatch(/BTC.*1d/);
  });

  it('history starting a full candle after begin (Hyperliquid keeps ~5000 candles) → 400 with the first available date', async () => {
    mocked.mockResolvedValueOnce([day(105), day(106)]);
    const err = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 106 * DAY }).catch((e) => e);
    expect(err).toBeInstanceOf(MarketDataRequestError);
    expect(err.message).toContain(new Date(105 * DAY * 1000).toISOString().slice(0, 10));
  });

  it('a begin that is not on a candle boundary is not a truncation (first candle < begin + one interval)', async () => {
    mocked.mockResolvedValueOnce([day(101), day(102)]);
    const out = await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY + 1, end: 102 * DAY });
    expect(out.map((c) => c.time)).toEqual([101 * DAY, 102 * DAY]);
  });
});

describe('MarketDataRepository.findCandlesUpToNow', () => {
  beforeEach(() => jest.useFakeTimers({ now: (102 * DAY + 3_600) * 1000 }));
  afterEach(() => jest.useRealTimers());

  it('ends with the candle still open, which a backtest leaves out', async () => {
    mocked.mockResolvedValue([day(100), day(101), day(102)]);
    const times = (candles: { time: number }[]) => candles.map(({ time }) => time / DAY);
    expect(times(await repo.findCandlesUpToNow({ coin: 'BTC', interval: '1d', begin: 100 * DAY }))).toEqual([100, 101, 102]);
    expect(times(await repo.findCandles({ coin: 'BTC', interval: '1d', begin: 100 * DAY, end: 200 * DAY }))).toEqual([100, 101]);
  });

  it('gives what there is of a shorter history, or nothing: the caller knows what it needs', async () => {
    mocked.mockResolvedValueOnce([day(101)]);
    expect(await repo.findCandlesUpToNow({ coin: 'BTC', interval: '1d', begin: 10 * DAY })).toHaveLength(1);
    expect(await repo.findCandlesUpToNow({ coin: 'BTC', interval: '1d', begin: 10 * DAY })).toEqual([]);
  });

  it('fails like a backtest on an unknown coin and on a silent source', async () => {
    await expect(repo.findCandlesUpToNow({ coin: 'NOPE', interval: '1d', begin: 0 })).rejects.toThrow(MarketDataRequestError);
    mocked.mockRejectedValueOnce(new HyperliquidRequestError('down'));
    await expect(repo.findCandlesUpToNow({ coin: 'BTC', interval: '1d', begin: 0 })).rejects.toThrow(MarketDataUnavailableError);
  });
});
