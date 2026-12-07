import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { errorMessage } from './error-message';

const problem = (status: number, detail: string, engineCode: number) =>
  new HttpError(status, JSON.stringify({ status, detail, engineCode }));

describe('errorMessage', () => {
  it.each([
    [problem(400, 'long.left.period must be >= 1', 5), /^Invalid rule: long\.left\.period/],
    [problem(400, 'window too short', 1), /^Impossible value: window too short/],
    [problem(400, 'coin must be…', -1), /^Invalid input: coin must be/],
    [problem(422, "/ must have required property 'long'", -1), /rephrase/i],
    [problem(429, 'ThrottlerException: Too Many Requests', -1), /^Too many requests: wait a minute/],
    [problem(503, 'Local AI busy, retry in a moment', -1), /^Service unavailable: Local AI busy/],
    [problem(500, 'Internal error', 4), /^Server error \(500\)/],
    [new TypeError('Failed to fetch'), /^Network error: Failed to fetch/],
    ['boom', /^Network error: boom/],
    [new HttpError(400, 'not json'), /^Invalid input: not json/],
  ])('%s', (error, expected) => {
    expect(errorMessage(error)).toMatch(expected);
  });
});
