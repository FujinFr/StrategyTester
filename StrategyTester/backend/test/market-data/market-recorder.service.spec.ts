import type { MarketDatabase } from '../../src/database/services/market-database.service';
import type { FundingRepository } from '../../src/market-data/repositories/funding.repository';
import type { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import type { OpenInterestRepository } from '../../src/market-data/repositories/open-interest.repository';
import { MarketRecorder } from '../../src/market-data/services/market-recorder.service';

const TEN_PAST = Date.UTC(2027, 0, 1, 10, 10);
const TEN = new Date(Date.UTC(2027, 0, 1, 10));

const database = { isConfigured: true, connect: jest.fn() };
const openInterest = { record: jest.fn() };
const funding = { fillHistory: jest.fn() };
const marketData = { findCoins: jest.fn() };
let recorder: MarketRecorder;

beforeEach(() => {
  jest.useFakeTimers({ now: TEN_PAST });
  jest.resetAllMocks();
  database.isConfigured = true;
  database.connect.mockResolvedValue(true);
  openInterest.record.mockResolvedValue(200);
  marketData.findCoins.mockResolvedValue(Array.from({ length: 60 }, (_, i) => ({ coin: `C${i}` })));
  recorder = new MarketRecorder(
    database as unknown as MarketDatabase, openInterest as unknown as OpenInterestRepository,
    funding as unknown as FundingRepository, marketData as unknown as MarketDataRepository,
  );
});
afterEach(() => {
  recorder.onModuleDestroy();
  jest.useRealTimers();
});

describe('MarketRecorder', () => {
  it('records the open interest once an hour, even started in the middle of one', async () => {
    recorder.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(49 * 60_000);
    expect(openInterest.record.mock.calls).toEqual([[TEN]]);
    await jest.advanceTimersByTimeAsync(2 * 60_000);
    expect(openInterest.record).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a failure', () => openInterest.record.mockRejectedValueOnce(new Error('HTTP 500'))],
    ['an answer without a figure', () => openInterest.record.mockResolvedValueOnce(0)],
  ])('tries the hour again after %s, and fills the funding all the same', async (_case, fail) => {
    fail();
    await recorder.tick();
    expect(funding.fillHistory).toHaveBeenCalledTimes(1);
    await recorder.tick();
    expect(openInterest.record).toHaveBeenCalledTimes(2);
  });

  it('fills the funding of the fifty most traded coins', async () => {
    await recorder.tick();
    const [coins] = funding.fillHistory.mock.calls[0];
    expect(coins).toHaveLength(50);
    expect(coins[0]).toBe('C0');
  });

  it('does nothing while the database is down, and goes on once it is back', async () => {
    database.connect.mockResolvedValueOnce(false);
    await recorder.tick();
    expect(openInterest.record).not.toHaveBeenCalled();
    await recorder.tick();
    expect(openInterest.record).toHaveBeenCalledTimes(1);
  });

  it('a tick that lasts is not joined by the next one', async () => {
    let end = (): void => undefined;
    funding.fillHistory.mockReturnValueOnce(new Promise<void>((resolve) => { end = resolve; }));
    const first = recorder.tick();
    await jest.advanceTimersByTimeAsync(0);
    await recorder.tick();
    expect(database.connect).toHaveBeenCalledTimes(1);
    end();
    await first;
  });

  it('never starts without a database', async () => {
    database.isConfigured = false;
    recorder.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(3 * 60_000);
    expect(database.connect).not.toHaveBeenCalled();
  });
});
