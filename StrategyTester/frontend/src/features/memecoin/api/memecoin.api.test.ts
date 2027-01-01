import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import { fetchMarketHype, fetchPerformance, fetchPortfolio, fetchPosition, fetchPositions, fetchReturns, fetchToken, fetchTokenCreator, fetchTokenHistory, fetchTokens, fetchTweetVerifications, fetchWalletTrades, fetchWatchedWallets, verifyTweet } from './memecoin.api';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const page = { items: [], nextCursor: null };

/** A fresh Response per call: a body can be read only once. */
function spyFetch(response: Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(response.clone()));
}

describe('memecoin api client (relative URLs through the shared http client)', () => {
  it('fetchTokens: no filter, no cursor → bare route', async () => {
    const spy = spyFetch(json(200, page));
    await expect(fetchTokens()).resolves.toEqual(page);
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens');
  });

  it('fetchTokens: status and cursor become query parameters, encoded', async () => {
    const spy = spyFetch(json(200, page));
    await fetchTokens({ status: 'quarantined', cursor: 'a+b/c=' });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens?status=quarantined&cursor=a%2Bb%2Fc%3D');
  });

  it('fetchToken: the mint is a path segment', async () => {
    const spy = spyFetch(json(200, { mint: 'M' }));
    await fetchToken('So11111111111111111111111111111111111111112');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens/So11111111111111111111111111111111111111112');
  });

  it('fetchToken: a mint cannot escape its path segment', async () => {
    const spy = spyFetch(json(404, {}));
    await fetchToken('../health?x=1').catch(() => undefined);
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens/..%2Fhealth%3Fx%3D1');
  });

  it('fetchTokenHistory: pages of 200, order and cursor forwarded (no order = the API default)', async () => {
    const spy = spyFetch(json(200, page));
    await fetchTokenHistory('MINT');
    await fetchTokenHistory('MINT', { cursor: 'next' });
    await fetchTokenHistory('MINT', { order: 'desc' });
    await fetchTokenHistory('MINT', { order: 'desc', cursor: 'next' });
    expect(spy.mock.calls.map((call) => call[0])).toEqual([
      '/api/memecoin/tokens/MINT/history?limit=200',
      '/api/memecoin/tokens/MINT/history?limit=200&cursor=next',
      '/api/memecoin/tokens/MINT/history?limit=200&order=desc',
      '/api/memecoin/tokens/MINT/history?limit=200&order=desc&cursor=next',
    ]);
  });

  it('an error answer is an HttpError carrying the status', async () => {
    spyFetch(json(404, { detail: 'Token not found' }));
    const error: unknown = await fetchToken('MINT').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpError);
    expect([(error as HttpError).status, (error as HttpError).detail]).toEqual([404, 'Token not found']);
  });

  it('fetchPositions: strategy, status and cursor as query parameters', async () => {
    const spy = spyFetch(json(200, page));
    await fetchPositions({ strategy: 'baseline' });
    await fetchPositions({ strategy: 'filtered', status: 'unevaluable', cursor: 'x/y' });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/positions?strategy=baseline');
    expect(spy.mock.calls[1]?.[0]).toBe('/api/memecoin/positions?strategy=filtered&status=unevaluable&cursor=x%2Fy');
  });

  it('fetchPosition: the id cannot escape its path segment', async () => {
    const spy = spyFetch(json(404, {}));
    await fetchPosition('../portfolio').catch(() => undefined);
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/positions/..%2Fportfolio');
  });

  it('fetchPortfolio: GET /portfolio', async () => {
    const spy = spyFetch(json(200, { openPositions: 0 }));
    await expect(fetchPortfolio('filtered')).resolves.toEqual({ openPositions: 0 });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/portfolio?strategy=filtered');
  });

  it('fetchPerformance: GET /performance', async () => {
    const spy = spyFetch(json(200, { wins: 0 }));
    await expect(fetchPerformance('filtered')).resolves.toEqual({ wins: 0 });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/performance?strategy=filtered');
  });

  it('fetchReturns: GET /market/returns', async () => {
    const spy = spyFetch(json(200, { rows: [] }));
    await expect(fetchReturns()).resolves.toEqual({ rows: [] });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/market/returns');
  });

  it('fetchMarketHype: GET /market/hype', async () => {
    const spy = spyFetch(json(200, { score: null }));
    await expect(fetchMarketHype()).resolves.toEqual({ score: null });
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/market/hype');
  });

  it('fetchTokenCreator: under the token, the mint cannot escape its path segment', async () => {
    const spy = spyFetch(json(200, { knownTokens: 1 }));
    await fetchTokenCreator('../x');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens/..%2Fx/creator');
  });

  it('fetchTweetVerifications: under the token, the mint cannot escape its path segment', async () => {
    const spy = spyFetch(json(200, { items: [] }));
    await fetchTweetVerifications('../x');
    expect(spy.mock.calls[0]?.[0]).toBe('/api/memecoin/tokens/..%2Fx/tweet-verifications');
  });

  it('verifyTweet: POST with the link and the mint', async () => {
    const spy = spyFetch(json(202, { id: '1' }));
    await verifyTweet('https://x.com/jack/status/20', 'M');
    expect(spy.mock.calls[0]).toEqual(['/api/memecoin/tweets/verify', expect.objectContaining({
      method: 'POST', body: '{"url":"https://x.com/jack/status/20","mint":"M"}',
    })]);
  });

  it('fetchWatchedWallets: bare route, then the cursor', async () => {
    const spy = spyFetch(json(200, page));
    await fetchWatchedWallets();
    await fetchWatchedWallets({ cursor: 'a+b' });
    expect(spy.mock.calls.map((call) => call[0])).toEqual(['/api/memecoin/watched-wallets', '/api/memecoin/watched-wallets?cursor=a%2Bb']);
  });

  it('fetchWalletTrades: bare route, then the cursor', async () => {
    const spy = spyFetch(json(200, page));
    await fetchWalletTrades();
    await fetchWalletTrades({ cursor: 'a+b' });
    expect(spy.mock.calls.map((call) => call[0])).toEqual(['/api/memecoin/wallet-trades', '/api/memecoin/wallet-trades?cursor=a%2Bb']);
  });
});
