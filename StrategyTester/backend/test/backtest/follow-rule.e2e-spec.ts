// HTTP contract of POST /api/backtest/rule/follow, through the real Nest pipeline and the real engine, on fixed candles.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import { createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const DAY = 86_400;
const START = 1_577_836_800;
const at = (day: number): number => START + day * DAY;
const candle = (day: number, open: number, close: number): ICandle => ({ time: at(day), open, high: Math.max(open, close), low: Math.min(open, close), close, volume: 1 });
// 100 and out, above 105 and in: bought at the open of day 3, sold at that of day 6, bought again at that of day 8
const CLOSES = [100, 100, 110, 120, 132, 100, 90, 110, 121];
const candles: ICandle[] = CLOSES.map((close, day) => candle(day, CLOSES[day - 1] ?? 100, close));
const above = (value: number): string => JSON.stringify({
  version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value } },
});
const body = { coin: 'BTC', interval: '1d', feeBps: 0, slippageBps: 0, ruleJson: above(105) };

describe('POST /api/backtest/rule/follow', () => {
  const apps: INestApplication[] = [];
  const follow = async (sent: object, upTo: ICandle[] = candles) => {
    const app = await createTestApp(testEnv, upTo);
    apps.push(app);
    return request(app.getHttpServer()).post('/api/backtest/rule/follow').send(sent);
  };
  afterEach(async () => { await Promise.all(apps.splice(0).map((app) => app.close())); });

  it('counts from the last candle closed at that instant, and keeps the position held now', async () => {
    const res = await follow({ ...body, since: at(5) + 3_600 }); // day 4 is closed at 132, day 5 is not
    expect(res.status).toBe(200);
    const { returnPct, holdingPct, trades, position, price, equity, holdingEquity } = res.body;
    expect(price).toBe(121);
    expect(equity.map(({ time }: { time: number }) => time)).toEqual([4, 5, 6, 7, 8].map(at));
    expect(holdingEquity).toHaveLength(5);
    expect([equity[0].equity, holdingEquity[0].equity]).toEqual([10_000, 10_000]);
    expect(equity[4].equity).toBeCloseTo(100 * (100 + returnPct), 6);
    expect(holdingPct).toBeCloseTo(100 * (121 / 132 - 1), 9);
    // joined at 132, out at 100, in again from 110 to 121
    expect(returnPct).toBeCloseTo(100 * ((100 / 132) * (121 / 110) - 1), 9);
    expect(trades).toEqual([expect.objectContaining({ side: 'LONG', entryTime: at(3), exitTime: at(6), exitPrice: 100 })]);
    expect(position).toEqual({ side: 'LONG', entryTime: at(8), entryPrice: 110, returnPct: expect.closeTo(10, 9) });
  });

  it('acts at the open of the candle still running, on the signal of the one just closed', async () => {
    const res = await follow({ ...body, since: at(6) }, candles.slice(0, 7)); // day 5 closed at 100: out at the open of day 6
    expect(res.body).toMatchObject({ position: null, returnPct: 0 });
    expect(res.body.trades).toHaveLength(1);
  });

  it('is out of the market when it got out at the open of a candle that has not moved yet', async () => {
    const still = [...candles.slice(0, 6), candle(6, 100, 100)];
    const res = await follow({ ...body, since: at(6) }, still);
    expect(res.body.position).toBeNull();
    expect(res.body.trades).toHaveLength(1);
    const held = [...candles.slice(0, 8), candle(8, 110, 110)];
    expect((await follow({ ...body, since: at(8) }, held)).body.position).toMatchObject({ entryTime: at(8), entryPrice: 110 });
  });

  it('refuses a rule whose indicators were not ready at that instant', async () => {
    const ruleJson = JSON.stringify({ version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 6 } } });
    const res = await follow({ ...body, ruleJson, since: at(4) });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(1);
    expect((await follow({ ...body, ruleJson, since: at(7) })).status).toBe(200);
  });

  it('leaves out what was closed before', async () => {
    const res = await follow({ ...body, since: at(8) });
    expect(res.body.trades).toEqual([]);
    expect(res.body.position.entryTime).toBe(at(8));
  });

  it('starts at zero', async () => {
    const res = await follow({ ...body, since: at(9) });
    expect(res.body).toMatchObject({ returnPct: 0, holdingPct: 0 });
    expect(res.body.equity).toHaveLength(1);
  });

  it('says it when the exchange no longer has the first day', async () => {
    const res = await follow({ ...body, since: at(0) + 3_600 });
    expect(res.status).toBe(400);
    expect(res.body.detail).toMatch(/only keeps the last 5,000\. Follow the strategy again/);
    expect((await follow({ ...body, since: at(3) }, [])).status).toBe(400);
  });

  it.each([
    ['no instant', { since: undefined }], ['an instant in ms', { since: at(5) * 1000 }], ['a fraction of a second', { since: at(5) + 0.5 }],
    ['text that is not JSON', { ruleJson: '{' }], ['an unknown interval', { interval: '5m' }],
  ])('answers 400 on %s', async (_, wrong) => {
    const res = await follow({ ...body, since: at(5), ...wrong });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(-1);
  });

  it('gives the path of a wrong rule', async () => {
    const res = await follow({ ...body, since: at(5), ruleJson: '{"version":1,"long":{"type":"nope"}}' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ engineCode: 5, detail: expect.stringContaining('long') });
  });
});
