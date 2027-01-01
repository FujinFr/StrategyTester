import { fundingHistory } from '../../../src/integrations/hyperliquid/POST/info/funding-history';
import { HyperliquidRequestError } from '../../../src/integrations/hyperliquid/errors/hyperliquid.errors';

const URL = 'https://hl.test/info';
const REQUEST = { coin: 'BTC', startTime: 1_780_264_800_000, endTime: 1_780_268_400_000 };
const answer = (body: unknown, res: Partial<Response> = {}): jest.SpyInstance =>
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => body, ...res } as Response);

afterEach(() => jest.restoreAllMocks());

describe('fundingHistory (POST /info {type:"fundingHistory"})', () => {
  it('asks a coin and a range, and keeps the time and the rate', async () => {
    const spy = answer([{ coin: 'BTC', fundingRate: '-0.0000054436', premium: '-0.0005435491', time: 1_780_264_800_006 }]);
    await expect(fundingHistory(URL, REQUEST)).resolves.toEqual([{ time: 1_780_264_800_006, fundingRate: '-0.0000054436' }]);
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({ type: 'fundingHistory', ...REQUEST });
  });

  it.each([
    ['another shape', { nope: [] }],
    ['a rate that is not a number', [{ coin: 'BTC', fundingRate: '', time: 1 }]],
    ['null (an unknown coin)', null],
  ])('%s → HyperliquidRequestError', async (_case, body) => {
    answer(body);
    await expect(fundingHistory(URL, REQUEST)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });

  it('non-2xx → HyperliquidRequestError', async () => {
    answer(null, { ok: false, status: 429, text: async () => 'null' });
    await expect(fundingHistory(URL, REQUEST)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });
});
