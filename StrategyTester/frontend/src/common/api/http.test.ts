import { describe, expect, it, vi } from 'vitest';
import { HttpError, postJson, shouldRetryRequest } from './http';

function mockFetch(status: number, body: string): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status }));
}

describe('postJson', () => {
  it('POSTs JSON to the RELATIVE path and returns the parsed body', async () => {
    const spy = mockFetch(200, '{"ok":true}');
    await expect(postJson('/api/x', { a: 1 })).resolves.toEqual({ ok: true });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/x');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({ a: 1 });
  });

  it('throws HttpError carrying status, detail and engineCode of a problem+json body', async () => {
    mockFetch(400, '{"status":400,"detail":"long.left.period: must be >= 1","engineCode":5}');
    const err = await postJson('/api/x', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 400, detail: 'long.left.period: must be >= 1', engineCode: 5 });
  });

  it('throws HttpError on a 2xx whose body is not JSON (proxy HTML page)', async () => {
    mockFetch(200, '<html>');
    await expect(postJson('/api/x', {})).rejects.toMatchObject({ status: 200, body: '<html>' });
  });

  it('keeps the raw text when the error body is not JSON', async () => {
    mockFetch(502, 'Bad Gateway');
    const err = await postJson('/api/x', {}).catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 502, body: 'Bad Gateway', detail: undefined, engineCode: undefined });
  });
});

describe('shouldRetryRequest', () => {
  it('never retries a 4xx (the answer will not change)', () => {
    for (const status of [400, 404, 422, 429]) expect(shouldRetryRequest(0, new HttpError(status, ''))).toBe(false);
  });

  it('retries a network error or a 5xx twice, then gives up', () => {
    for (const error of [new TypeError('Failed to fetch'), new HttpError(503, '')]) {
      expect([0, 1, 2, 3].map((count) => shouldRetryRequest(count, error))).toEqual([true, true, false, false]);
    }
  });
});
