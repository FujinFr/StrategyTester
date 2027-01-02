// The repositories against a real MongoDB (testcontainers). Without Docker the suite is reported as skipped.
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { Connection } from 'mongoose';
import type { Env } from '../../src/config/env';
import { MarketDatabase } from '../../src/database/services/market-database.service';
import { metaAndAssetCtxs } from '../../src/integrations/hyperliquid/POST/info/meta-and-asset-ctxs';
import { FundingPage, FundingPageSchema } from '../../src/market-data/entities/funding-page.entity';
import { OpenInterest, OpenInterestSchema } from '../../src/market-data/entities/open-interest.entity';
import { FundingPagesRepository } from '../../src/market-data/repositories/funding-pages.repository';
import { OpenInterestRepository } from '../../src/market-data/repositories/open-interest.repository';
import { isDockerAvailable } from '../utils/docker';
import { findMissingPropDescriptions } from '../utils/mongoose-descriptions';

jest.mock('../../src/integrations/hyperliquid/POST/info/meta-and-asset-ctxs');
const perps = metaAndAssetCtxs as jest.MockedFunction<typeof metaAndAssetCtxs>;

const DAY = 86_400_000;
const START = Date.UTC(2024, 0, 1);
const RATES = [{ time: START / 1000, rate: 0.0000125 }, { time: START / 1000 + 3_600, rate: -0.0001 }];

const docker: boolean = isDockerAvailable();
if (!docker) console.warn('SKIPPED: Docker is not available, the database tests cannot run');

describe('entities', () => {
  it('describe every field', () => {
    expect(findMissingPropDescriptions(FundingPage.name, FundingPageSchema)).toEqual([]);
    expect(findMissingPropDescriptions(OpenInterest.name, OpenInterestSchema)).toEqual([]);
  });
});

describe('without a database', () => {
  it('finds nothing, keeps nothing, and does not wait', async () => {
    const database = new MarketDatabase({} as Env);
    const pages = new FundingPagesRepository(database);
    expect(await database.connect()).toBe(false);
    expect(await pages.find('BTC', [START], DAY)).toEqual(new Map());
    expect(await pages.findStarts('BTC', DAY)).toBeNull();
    expect(await pages.keep({ coin: 'BTC', start: START, lengthMs: DAY, rates: RATES })).toBe(false);
    await database.onModuleDestroy();
  });
});

it('once closed, is not opened again by a recorder that was still running', async () => {
  const database = new MarketDatabase({ MONGODB_URI: 'mongodb://127.0.0.1:1/marketdata' } as Env);
  const openUri = jest.spyOn(Connection.prototype, 'openUri');
  await database.onModuleDestroy();
  expect(await database.connect()).toBe(false);
  expect(openUri).not.toHaveBeenCalled();
});

(docker ? describe : describe.skip)('with a MongoDB', () => {
  let container: StartedMongoDBContainer;
  let database: MarketDatabase;
  let pages: FundingPagesRepository;
  let openInterest: OpenInterestRepository;

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const env = { MONGODB_URI: `${container.getConnectionString()}/marketdata?directConnection=true`, HYPERLIQUID_INFO_URL: 'https://hl.test/info' } as Env;
    database = new MarketDatabase(env);
    pages = new FundingPagesRepository(database);
    openInterest = new OpenInterestRepository(env, database);
    expect(database.isReady).toBe(false);
    expect(await database.connect()).toBe(true);
  }, 180_000);

  afterAll(async () => {
    await database?.onModuleDestroy();
    await container?.stop();
  }, 30_000);

  it('gives back the payments of a page as they were, and only the first version of it', async () => {
    await pages.keep({ coin: 'BTC', start: START, lengthMs: DAY, rates: RATES });
    expect(await pages.keep({ coin: 'BTC', start: START, lengthMs: DAY, rates: [] })).toBe(true);
    expect(await pages.find('BTC', [START, START + DAY], DAY)).toEqual(new Map([[START, RATES]]));
    expect(await pages.findStarts('BTC', DAY)).toEqual(new Set([START]));
  });

  it('takes neither the page of another coin nor one of another length', async () => {
    await pages.keep({ coin: 'ETH', start: START, lengthMs: 2 * DAY, rates: RATES });
    expect(await pages.find('ETH', [START], DAY)).toEqual(new Map());
    expect(await pages.findStarts('ETH', DAY)).toEqual(new Set());
    expect(await pages.find('SOL', [START], DAY)).toEqual(new Map());
  });

  it('records the open interest of an hour once', async () => {
    const hour = new Date(START);
    perps.mockResolvedValueOnce([{ name: 'BTC', isDelisted: false, openInterest: '10.5', markPx: '40000' }]);
    expect(await openInterest.record(hour)).toBe(1);
    perps.mockResolvedValueOnce([{ name: 'BTC', isDelisted: false, openInterest: '99', markPx: '1' }]);
    await openInterest.record(hour);
    const records = await database.model(OpenInterest.name, OpenInterestSchema, 'openinterests').find({ hour }).lean();
    expect(records).toEqual([expect.objectContaining({ coin: 'BTC', coins: 10.5, markPrice: 40_000, measuredAt: expect.any(Date) })]);
  });

  it('gives the hours of one coin back, oldest first, without those older than 90 days', async () => {
    const now = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const record = async (hour: number, openInterestOfSol: string) => {
      perps.mockResolvedValueOnce([
        { name: 'SOL', isDelisted: false, openInterest: openInterestOfSol, markPx: '200' },
        { name: 'ETH', isDelisted: false, openInterest: '7', markPx: '3000' },
      ]);
      await openInterest.record(new Date(hour));
    };
    await record(now, '12');
    await record(now - 3_600_000, '11');
    await record(now - 91 * DAY, '1');
    expect(await openInterest.findHistory('SOL')).toEqual({
      isRecording: true,
      points: [{ time: now / 1000 - 3_600, coins: 11, markPrice: 200 }, { time: now / 1000, coins: 12, markPrice: 200 }],
    });
    expect(await openInterest.findHistory('DOGE')).toEqual({ isRecording: true, points: [] });
  });
});
