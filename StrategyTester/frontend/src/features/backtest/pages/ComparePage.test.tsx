import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import { coin } from '../test/coin';
import type { CheckStart, CoinResult, MetricsDto, Rule } from '../types';
import { BREAKOUT_RULE } from '../utils/comparison';
import ComparePage from './ComparePage';

vi.mock('../api/client');
const compareRule = vi.mocked(api.compareRule);
const fetchCoins = vi.mocked(api.fetchCoins);

const metrics = (totalReturnPct: number): MetricsDto =>
  ({ totalReturnPct, cagrPct: 1, sharpe: 1, maxDDPct: 5, winRatePct: 50, profitFactor: 1, numTrades: 3 });
const tested = (coin: string, totalReturnPct: number): CoinResult => ({ coin, metrics: metrics(totalReturnPct), holdingPct: 20 - totalReturnPct, error: null });

function renderPage(state?: CheckStart) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/backtest/compare', state }]}><ComparePage /></MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;
const typeCoins = (user: User, ...coins: string[]) => user.type(screen.getByLabelText(/assets/i), coins.map((coin) => `${coin}{Enter}`).join(''));
async function fillAndCompare(user: User) {
  await user.clear(screen.getByLabelText(/initial capital/i));
  await user.type(screen.getByLabelText(/initial capital/i), '10000');
  await user.click(screen.getByRole('button', { name: 'Compare' }));
}
const firstCells = () => screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0]!.textContent);

beforeEach(() => {
  compareRule.mockReset();
  fetchCoins.mockReset();
  fetchCoins.mockResolvedValue([coin('BTC', { dayVolumeUsd: 3e9 }), coin('ETH', { dayVolumeUsd: 1e9 })]);
});

describe('ComparePage', () => {
  it('compares the breakout example on the most traded coins, sums up, warns about the bias and sorts', async () => {
    compareRule.mockResolvedValue({
      coins: [tested('BTC', 9), { coin: 'NEW', metrics: null, holdingPct: null, error: 'listed too late' }, tested('ETH', 10), tested('SOL', -3)],
      medianReturnPct: 9, winningCoinsPct: 200 / 3, beatingHoldingPct: 25,
    });
    const user = renderPage();
    const mostTraded = screen.getByRole('button', { name: /most traded/i });
    await vi.waitFor(() => expect(mostTraded).toBeEnabled());
    await user.click(mostTraded);
    await fillAndCompare(user);

    expect(await screen.findByText('3 of 4')).toBeInTheDocument();
    expect(screen.getByText(/flatters the result/)).toBeInTheDocument();
    expect(screen.getByText(/listed too late/)).toHaveTextContent('NEW: listed too late');
    const [sent] = compareRule.mock.calls[0]!;
    expect(sent).toMatchObject({ coins: ['BTC', 'ETH'], interval: '1d', initialCapital: 10000, feeBps: 10, slippageBps: 0 });
    expect(sent).not.toHaveProperty('coin');
    expect(JSON.parse(sent.ruleJson)).toEqual(BREAKOUT_RULE);

    expect(firstCells()).toEqual(['BTC', 'NEW', 'ETH', 'SOL']);
    await user.click(screen.getByRole('button', { name: 'Return' }));
    expect(firstCells()).toEqual(['ETH', 'BTC', 'SOL', 'NEW']);
    await user.click(screen.getByRole('button', { name: 'Return' }));
    expect(firstCells()).toEqual(['SOL', 'BTC', 'ETH', 'NEW']);
    expect(screen.getByText('Better than holding').parentElement).toHaveTextContent('25%');
    expect(within(screen.getByRole('row', { name: /BTC/ })).getAllByRole('cell')[1]).toHaveTextContent('11.00%');
    await user.click(screen.getByRole('button', { name: 'Buy and hold' }));
    expect(firstCells()).toEqual(['SOL', 'BTC', 'ETH', 'NEW']);
  });

  it('compares the rule it was opened with, on coins typed by hand when the list is unavailable', async () => {
    fetchCoins.mockRejectedValue(new HttpError(503, ''));
    compareRule.mockResolvedValue({ coins: [], medianReturnPct: null, winningCoinsPct: null, beatingHoldingPct: null });
    const rule: Rule = { version: 1, name: 'My rule', long: { type: 'gt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } } };
    const user = renderPage({ rule });
    expect(screen.getByText('SMA(10) > SMA(30)')).toBeInTheDocument();
    await typeCoins(user, 'BTC', 'kPEPE');
    await fillAndCompare(user);
    await vi.waitFor(() => expect(compareRule).toHaveBeenCalled());
    expect(compareRule.mock.calls[0]![0].coins).toEqual(['BTC', 'kPEPE']);
    expect(JSON.parse(compareRule.mock.calls[0]![0].ruleJson)).toEqual(rule);
    // nothing could be tested: no made-up figure
    expect(await screen.findByText('0 of 0')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('opened from a report, starts from its asset, dates and costs', async () => {
    compareRule.mockResolvedValue({ coins: [], medianReturnPct: null, winningCoinsPct: null, beatingHoldingPct: null });
    const user = renderPage({
      rule: BREAKOUT_RULE,
      market: { coin: 'SOL', interval: '4h', beginDate: '2026-01-01', endDate: '2026-02-01', initialCapital: '500', feeBps: '5', slippageBps: '20' },
    });
    await typeCoins(user, 'ETH');
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    await vi.waitFor(() => expect(compareRule).toHaveBeenCalled());
    expect(compareRule.mock.calls[0]![0]).toMatchObject({
      coins: ['SOL', 'ETH'], interval: '4h', beginTime: Date.UTC(2026, 0, 1) / 1000, initialCapital: 500, feeBps: 5, slippageBps: 20,
    });
  });

  it('sends nothing with a single coin or an empty capital, and says why on the fields', async () => {
    const user = renderPage();
    await typeCoins(user, 'BTC');
    await user.clear(screen.getByLabelText(/initial capital/i));
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByText(/between 2 and 10 assets/i)).toBeInTheDocument();
    expect(screen.getByText(/capital must be above zero/i)).toBeInTheDocument();
    expect(compareRule).not.toHaveBeenCalled();
  });

  it('shows a targeted message when the comparison fails', async () => {
    compareRule.mockRejectedValue(new HttpError(400, JSON.stringify({ status: 400, detail: 'long.type: unknown', engineCode: 5 })));
    const user = renderPage();
    await typeCoins(user, 'BTC', 'ETH');
    await fillAndCompare(user);
    expect(await screen.findByText('Invalid rule')).toBeInTheDocument();
  });
});
