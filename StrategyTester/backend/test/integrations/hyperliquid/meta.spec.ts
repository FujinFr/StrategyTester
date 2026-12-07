import { meta } from '../../../src/integrations/hyperliquid/POST/info/meta';
import { HyperliquidRequestError } from '../../../src/integrations/hyperliquid/errors/hyperliquid.errors';

const URL = 'https://hl.test/info';

function mockFetch(res: Partial<Response> & { json?: () => Promise<unknown> }): jest.SpyInstance {
  return jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, ...res } as Response);
}

afterEach(() => jest.restoreAllMocks());

describe('meta (POST /info {type:"meta"})', () => {
  it('POSTs {type:"meta"} and returns the coin names, delisted ones included (their history exists)', async () => {
    const spy = mockFetch({ json: async () => ({ universe: [
      { name: 'BTC', szDecimals: 5, maxLeverage: 40 },
      { name: 'MATIC', szDecimals: 1, maxLeverage: 20, isDelisted: true },
    ] }) });
    await expect(meta(URL)).resolves.toEqual(['BTC', 'MATIC']);
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toBe(URL);
    expect(JSON.parse(init.body)).toEqual({ type: 'meta' });
  });

  it('unexpected shape → HyperliquidRequestError', async () => {
    mockFetch({ json: async () => ({ nope: [] }) });
    await expect(meta(URL)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });

  it('non-2xx → HyperliquidRequestError', async () => {
    mockFetch({ ok: false, status: 500, text: async () => 'null' });
    await expect(meta(URL)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });
});
