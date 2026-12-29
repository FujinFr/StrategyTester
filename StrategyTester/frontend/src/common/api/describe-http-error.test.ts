import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { describeHttpError } from './describe-http-error';

const problem = (status: number, detail: string, engineCode: number, retryAfterSeconds?: number) =>
  new HttpError(status, JSON.stringify({ status, detail, engineCode }), retryAfterSeconds);

describe('describeHttpError — one case per HTTP status', () => {
  it('an engine code is not read here: the status decides (backtest texts live in the backtest feature)', () => {
    expect(describeHttpError(problem(500, 'x', 5)).title).toBe('Server error (500)');
  });

  it.each([
    [problem(400, 'coin must match the pattern', -1), 'Invalid request', 'coin must match the pattern'],
    [problem(422, 'unprocessable', -1), 'Request cannot be processed', 'unprocessable'],
    [problem(503, 'Local AI busy, retry in a moment', -1), 'Service unavailable', 'Local AI busy, retry in a moment'],
    [problem(500, 'Internal error', -1), 'Server error (500)', 'Internal error'],
    [problem(404, 'Not found', -1), 'Request refused (404)', 'Not found'],
    [problem(413, 'request entity too large', -1), 'Request too large', 'request entity too large'],
    [problem(502, 'Bad Gateway', -1), 'Backend unreachable', 'The proxy cannot reach the server.'],
  ])('%#', (error, title, detail) => {
    expect(describeHttpError(error)).toEqual({ title, detail });
  });

  it.each([504, 408])('%i → timeout, nothing to add', (status) => {
    expect(describeHttpError(problem(status, 'Gateway Timeout', -1))).toEqual({
      title: "The server did not answer in time",
      detail: 'The server is overloaded or the request takes too long: try again in a moment.',
    });
  });

  it('429 reads Retry-After when present', () => {
    expect(describeHttpError(problem(429, 'ThrottlerException: Too Many Requests', -1, 42))).toEqual({
      title: 'Too many requests',
      detail: 'Try again in 42 s.',
    });
  });

  it('429 with a long Retry-After speaks in minutes, rounded up, above 90 s', () => {
    expect(describeHttpError(problem(429, 'x', -1, 90)).detail).toBe('Try again in 90 s.');
    expect(describeHttpError(problem(429, 'x', -1, 91)).detail).toBe('Try again in 2 min.');
    expect(describeHttpError(problem(429, 'x', -1, 600)).detail).toBe('Try again in 10 min.');
  });

  it('429 without a readable Retry-After asks to wait a minute', () => {
    expect(describeHttpError(problem(429, 'ThrottlerException', -1))).toEqual({
      title: 'Too many requests',
      detail: 'Wait about a minute, then try again.',
    });
  });

  it('a body that is not problem+json: the detail is the short raw text; an HTML page is dropped', () => {
    expect(describeHttpError(new HttpError(400, 'not json'))).toEqual({ title: 'Invalid request', detail: 'not json' });
    expect(describeHttpError(new HttpError(500, '<html>Oops</html>'))).toEqual({ title: 'Server error (500)' });
    expect(describeHttpError(new HttpError(503, ''))).toEqual({ title: 'Service unavailable' });
  });

  it.each(['{}', '{"message":"x"}', '[1]'])('a JSON-looking body %s is not a text for the user', (body) => {
    expect(describeHttpError(new HttpError(502, body))).toEqual({
      title: 'Backend unreachable',
      detail: 'The proxy cannot reach the server.',
    });
    expect(describeHttpError(new HttpError(500, body))).toEqual({ title: 'Server error (500)' });
  });

  it('a very long raw body is cut at 200 characters, trailing spaces removed, then "…"', () => {
    expect(describeHttpError(new HttpError(400, 'x'.repeat(500))).detail).toBe(`${'x'.repeat(200)}…`);
    expect(describeHttpError(new HttpError(400, `${'a'.repeat(199)} ${'b'.repeat(50)}`)).detail).toBe(`${'a'.repeat(199)}…`);
    expect(describeHttpError(new HttpError(400, 'x'.repeat(200))).detail).toBe('x'.repeat(200));
  });

  it.each([200, 204, 302])('a %i that reached the error path is not a refusal: a proxy answered something else than JSON', (status) => {
    expect(describeHttpError(new HttpError(status, '<html>login</html>'))).toEqual({
      title: 'Unexpected answer from the server',
      detail: 'The server answered something other than JSON (a proxy, or the network settings?).',
    });
  });
});

describe('describeHttpError — not an HttpError', () => {
  it('a network failure', () => {
    expect(describeHttpError(new TypeError('Failed to fetch'))).toEqual({
      title: 'Server unreachable',
      detail: 'Check your connection, and that the backend is running. (Failed to fetch)',
    });
  });

  it('any other Error is unexpected, with its message as the detail', () => {
    expect(describeHttpError(new Error('x'))).toEqual({ title: 'Unexpected error', detail: 'x' });
  });

  it('anything thrown that is not an Error is unexpected too', () => {
    expect(describeHttpError('boom')).toEqual({ title: 'Unexpected error', detail: 'boom' });
  });
});
