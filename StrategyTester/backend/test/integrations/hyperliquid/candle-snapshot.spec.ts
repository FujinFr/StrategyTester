import { candleSnapshot } from '../../../src/integrations/hyperliquid/POST/info/candle-snapshot';
import { IntegrationRequestError } from '../../../src/integrations/common/errors/integration.errors';
import { HyperliquidRequestError } from '../../../src/integrations/hyperliquid/errors/hyperliquid.errors';

const raw = { t: 1700000000000, T: 1700086399999, s: 'BTC', i: '1d', o: '1', h: '2', l: '0.5', c: '1.5', v: '10', n: 3 };
const URL = 'https://hl.test/info';
const req = { coin: 'BTC', interval: '1d' as const, startTime: 1, endTime: 2 };

function mockFetch(res: Partial<Response> & { json?: () => Promise<unknown> }): jest.SpyInstance {
  return jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, ...res } as Response);
}

afterEach(() => jest.restoreAllMocks());

describe('candleSnapshot (POST /info)', () => {
  it('POSTs {type:"candleSnapshot", req} as JSON to the /info endpoint', async () => {
    const spy = mockFetch({ json: async () => [raw] });
    await candleSnapshot(URL, req);
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toBe(URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ type: 'candleSnapshot', req });
  });

  it('returns the parsed candles', async () => {
    mockFetch({ json: async () => [raw] });
    await expect(candleSnapshot(URL, req)).resolves.toEqual([raw]);
  });

  it('returns [] for an empty array', async () => {
    mockFetch({ json: async () => [] });
    await expect(candleSnapshot(URL, req)).resolves.toEqual([]);
  });

  it('throws HyperliquidRequestError on a non-2xx status', async () => {
    mockFetch({ ok: false, status: 500, text: async () => 'boom' });
    await expect(candleSnapshot(URL, req)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });

  it('throws HyperliquidRequestError when the 200 body is not JSON', async () => {
    mockFetch({ json: async () => { throw new SyntaxError('bad'); } });
    await expect(candleSnapshot(URL, req)).rejects.toBeInstanceOf(IntegrationRequestError);
  });

  it('accepts very low prices', async () => {
    mockFetch({ json: async () => [{ ...raw, o: '0.00000123', l: '1e-7' }] });
    await expect(candleSnapshot(URL, req)).resolves.toHaveLength(1);
  });

  it('throws HyperliquidRequestError when the network fails', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(candleSnapshot(URL, req)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });

  it.each([
    ['not an array', { error: 'x' }],
    ['a price that is not numeric', [{ ...raw, o: 'abc' }]],
    ['an empty price string', [{ ...raw, c: '' }]],
    ['a missing field', [{ t: 1 }]],
    ['Infinity', [{ ...raw, h: 'Infinity' }]],
    ['a float timestamp', [{ ...raw, t: 1.5 }]],
    ['a non-numeric volume', [{ ...raw, v: 'x' }]],
  ])('rejects a malformed response: %s', async (_name, body) => {
    mockFetch({ json: async () => body });
    await expect(candleSnapshot(URL, req)).rejects.toBeInstanceOf(HyperliquidRequestError);
  });
});
