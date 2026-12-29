import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { describeBacktestError } from './describe-backtest-error';

const problem = (status: number, detail: string, engineCode: number) =>
  new HttpError(status, JSON.stringify({ status, detail, engineCode }));

describe('describeBacktestError — one case per engineCode', () => {
  it.each([
    [problem(400, 'window too short', 1), 'Impossible value', 'window too short'],
    [problem(500, 'unknown strategy 9', 2), 'Strategy unknown to the engine', 'unknown strategy 9'],
    [problem(500, 'NaN in the equity', 3), 'Calculation error in the engine', 'NaN in the equity'],
    [problem(500, 'engine crashed', 4), 'Internal error in the engine', 'engine crashed'],
    [problem(400, 'long.left.period: must be in [1, 5000], got 0', 5), 'Invalid rule', 'long.left.period: must be in [1, 5000], got 0'],
  ])('%#', (error, title, detail) => {
    expect(describeBacktestError(error)).toEqual({ title, detail });
  });

  it('the engine code wins over the status', () => {
    expect(describeBacktestError(problem(500, 'x', 5)).title).toBe('Invalid rule');
  });

  it('an unknown engine code falls back on the status', () => {
    expect(describeBacktestError(problem(500, 'x', 42)).title).toBe('Server error (500)');
  });
});

describe('describeBacktestError — backtest statuses, then the generic ones', () => {
  it('422 = the AI produced no valid rule', () => {
    expect(describeBacktestError(problem(422, "/ must have required property 'long'", -1))).toEqual({
      title: "The AI did not produce a valid rule",
      detail: "Rephrase your strategy.\n/ must have required property 'long'",
    });
  });

  it.each([504, 408])('%i → the computation took too long', (status) => {
    expect(describeBacktestError(problem(status, 'Gateway Timeout', -1))).toEqual({
      title: "The server did not answer in time",
      detail: 'The calculation takes too long or the server is overloaded: try again in a moment.',
    });
  });

  it('any other status and a network error take the generic text', () => {
    expect(describeBacktestError(problem(400, 'coin must match the pattern', -1))).toEqual({
      title: 'Invalid request',
      detail: 'coin must match the pattern',
    });
    expect(describeBacktestError(new TypeError('Failed to fetch')).title).toBe('Server unreachable');
  });
});
