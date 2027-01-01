import { describe, expect, it } from 'vitest';
import type { MetricsDto } from '../types';
import { versusHolding } from './versus-holding';

const metrics = (totalReturnPct: number): MetricsDto => (
  { totalReturnPct, cagrPct: 0, sharpe: 0, maxDDPct: 10, winRatePct: 0, profitFactor: 0, numTrades: 1 }
);

describe('versusHolding', () => {
  it.each([
    [5, -20, /earned 25\.00 points more than/],
    [-30, -20, /earned 10\.00 points less than/],
    [4, 4.001, /earned as much as/],
    [NaN, 4, /cannot be compared/],
    [5, null as unknown as number, /cannot be compared/], // what NaN becomes in JSON
  ])('strategy %d%%, holding %d%%', (strategy, holding, sentence) => {
    expect(versusHolding(metrics(strategy), metrics(holding))).toMatch(sentence);
  });
});
