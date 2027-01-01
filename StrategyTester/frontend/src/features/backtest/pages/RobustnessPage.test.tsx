import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import type { BacktestResponse, CheckStart, MarketFieldsValue, Rule, RuleResult } from '../types';
import RobustnessPage from './RobustnessPage';

vi.mock('../api/client');
const runPortfolio = vi.mocked(api.runPortfolio);
const runRuleBacktest = vi.mocked(api.runRuleBacktest);

const tested = (totalReturnPct: number): RuleResult =>
  ({ metrics: { totalReturnPct, maxDDPct: 9, cagrPct: 1, sharpe: 1, winRatePct: 50, profitFactor: 1, numTrades: 3 }, error: null });
const report = (totalReturnPct: number, holdingPct: number): BacktestResponse => ({
  metrics: tested(totalReturnPct).metrics!, equity: [], trades: [], buyAndHold: { metrics: tested(holdingPct).metrics!, equity: [] },
});
const RULE: Rule = { version: 1, name: 'Mine', long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'sma', period: 20 } } };

function renderPage(state?: CheckStart) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/backtest/robustness', state }]}><RobustnessPage /></MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const begin = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;
const button = () => screen.getByRole('button', { name: 'Test the robustness' });

const variantTable = () => screen.findByRole('table', { name: 'Result by change of the periods' });
const halfTable = () => screen.findByRole('table', { name: 'Result by half of the period' });

beforeEach(() => {
  runPortfolio.mockReset();
  runRuleBacktest.mockReset().mockResolvedValue(report(1, 1));
});

describe('RobustnessPage', () => {
  it('tests the rule it was opened with, its periods stretched, and sums up the changed ones', async () => {
    runPortfolio.mockResolvedValue({
      rules: [tested(-8), tested(2), tested(6), tested(50), tested(4), tested(-1), { metrics: null, error: 'history too short' }],
      correlations: [], withFirst: [], combined: null, buyAndHold: null,
    });
    const user = renderPage({ rule: RULE });
    expect(screen.getByText('Long when close > SMA(20)')).toBeInTheDocument();
    await user.click(button());

    const rows = within(await variantTable()).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, 2).map((cell) => cell.textContent))).toEqual([
      ['-30%', '-8.00%'], ['-20%', '2.00%'], ['-10%', '6.00%'], ['As written', '50.00%'], ['+10%', '4.00%'], ['+20%', '-1.00%'], ['+30%', '—'],
    ]);
    const [sent] = runPortfolio.mock.calls[0]!;
    expect(sent).toMatchObject({ coin: 'BTC', interval: '1d' });
    expect(sent.rulesJson.map((text) => JSON.parse(text).long.right.period)).toEqual([14, 16, 18, 20, 22, 24, 26]);
    expect(screen.getByText('3 of 5')).toBeInTheDocument();
    expect(screen.getByText('Median once changed').parentElement).toHaveTextContent('2.00%');
    expect(screen.getByText('Worst once changed').parentElement).toHaveTextContent('-8.00%');
    expect(screen.getByText(/history too short/)).toHaveTextContent('+30%: history too short');
  });

  it('tests the rule as written on each half of the dates, next to buy and hold', async () => {
    runPortfolio.mockResolvedValue({ rules: Array.from({ length: 7 }, () => tested(1)), correlations: [], withFirst: [], combined: null, buyAndHold: null });
    runRuleBacktest.mockImplementation(({ beginTime }) => Promise.resolve(beginTime === begin('2026-01-01') ? report(30, 45) : report(-12, 8)));
    const user = renderPage({ rule: RULE });
    fireEvent.change(screen.getByLabelText(/start/i), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText(/end/i), { target: { value: '2026-01-11' } });
    await user.click(button());

    const rows = within(await halfTable()).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, 4).map((cell) => cell.textContent))).toEqual([
      ['First half', '01/01/2026 – 05/01/2026', '45.00%', '30.00%'],
      ['Second half', '06/01/2026 – 11/01/2026', '8.00%', '-12.00%'],
    ]);
    expect(runRuleBacktest.mock.calls.map(([sent]) => JSON.parse(sent.ruleJson))).toEqual([RULE, RULE]);
  });

  it('opened from a report: runs on the market of that report, not on the default one', async () => {
    runPortfolio.mockResolvedValue({ rules: Array.from({ length: 7 }, () => tested(1)), correlations: [], withFirst: [], combined: null, buyAndHold: null });
    const market: MarketFieldsValue = {
      coin: 'ETH', interval: '4h', beginDate: '2026-01-01', endDate: '2026-01-11', initialCapital: '5000', feeBps: '4', slippageBps: '2',
    };
    const user = renderPage({ rule: RULE, market });
    await user.click(button());
    await variantTable();
    expect(runPortfolio.mock.calls[0]![0]).toMatchObject({
      coin: 'ETH', interval: '4h', initialCapital: 5000, feeBps: 4, slippageBps: 2,
      beginTime: Date.UTC(2026, 0, 1) / 1000, endTime: Date.UTC(2026, 0, 12) / 1000 - 1,
    });
  });

  it('keeps the other figures when a half cannot be tested, and says why', async () => {
    runPortfolio.mockResolvedValue({ rules: Array.from({ length: 7 }, () => tested(1)), correlations: [], withFirst: [], combined: null, buyAndHold: null });
    runRuleBacktest.mockRejectedValueOnce(new HttpError(400, JSON.stringify({ detail: 'history too short', engineCode: 5 })));
    const user = renderPage({ rule: RULE });
    await user.click(button());
    expect(await variantTable()).toBeInTheDocument();
    expect(await halfTable()).toBeInTheDocument();
    expect(screen.getByText(/history too short/)).toHaveTextContent('First half: Invalid rule: history too short');
  });

  it('drops the figures of the previous strategy when another one is chosen', async () => {
    runPortfolio.mockResolvedValue({ rules: Array.from({ length: 7 }, () => tested(1)), correlations: [], withFirst: [], combined: null, buyAndHold: null });
    const user = renderPage({ rule: RULE });
    await user.click(button());
    expect(await variantTable()).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Strategy' }));
    await user.click(screen.getByRole('option', { name: /momentum/ }));
    await vi.waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
  });

  it('refuses a rule without a period, and says why', () => {
    renderPage({ rule: { version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 1 } } } });
    expect(screen.getByText('This strategy has no period to change.')).toBeInTheDocument();
    expect(button()).toBeDisabled();
  });

  it('sends nothing when a market field is wrong', async () => {
    const user = renderPage();
    await user.clear(screen.getByLabelText(/initial capital/i));
    await user.click(button());
    expect(screen.getByText(/capital must be above zero/i)).toBeInTheDocument();
    expect(runPortfolio).not.toHaveBeenCalled();
  });

  it('shows a targeted message when the request fails', async () => {
    runPortfolio.mockRejectedValue(new HttpError(503, ''));
    const user = renderPage();
    await user.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/i);
  });
});
