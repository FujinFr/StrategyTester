import { metaAndAssetCtxs } from '../../../src/integrations/hyperliquid/POST/info/meta-and-asset-ctxs';
import { HyperliquidRequestError } from '../../../src/integrations/hyperliquid/errors/hyperliquid.errors';

const URL = 'https://hl.test/info';
const answer = (body: unknown, res: Partial<Response> = {}): jest.SpyInstance =>
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => body, ...res } as Response);

afterEach(() => jest.restoreAllMocks());

describe('metaAndAssetCtxs (POST /info {type:"metaAndAssetCtxs"})', () => {
  it('gives each perp its own figures: the two lists are in the same order', async () => {
    const spy = answer([
      { universe: [{ name: 'BTC', szDecimals: 5 }, { name: 'MATIC', szDecimals: 1, isDelisted: true }] },
      [{ dayNtlVlm: '3087307218.32', funding: '0.0000125', openInterest: '55656.8', markPx: '48309.5', prevDayPx: '49180.0', oraclePx: '48300' }, { dayNtlVlm: '0.0', midPx: null }],
    ]);
    await expect(metaAndAssetCtxs(URL)).resolves.toEqual([
      { name: 'BTC', isDelisted: false, dayNtlVlm: '3087307218.32', funding: '0.0000125', openInterest: '55656.8', markPx: '48309.5', prevDayPx: '49180.0' },
      { name: 'MATIC', isDelisted: true, dayNtlVlm: '0.0' },
    ]);
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({ type: 'metaAndAssetCtxs' });
  });

  it.each([
    ['another shape', { nope: [] }],
    ['lists of different lengths: the volumes would go to the wrong coins', [{ universe: [{ name: 'BTC' }, { name: 'ETH' }] }, [{ dayNtlVlm: '1' }]]],
  ])('%s → HyperliquidRequestError', async (_case, body) => {
    answer(body);
    await expect(metaAndAssetCtxs(URL)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });

  it('non-2xx → HyperliquidRequestError', async () => {
    answer(null, { ok: false, status: 500, text: async () => 'null' });
    await expect(metaAndAssetCtxs(URL)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });
});
