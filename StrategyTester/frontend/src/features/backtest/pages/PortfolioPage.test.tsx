import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import type { CheckStart, MarketFieldsValue, MetricsDto, PortfolioResponse, Rule } from '../types';
import { EXAMPLE_RULES } from '../utils/example-rules';
import PortfolioPage from './PortfolioPage';

vi.mock('../api/client');
vi.mock('../components/EquityChart', () => ({ default: ({ equity }: { equity: unknown[] }) => <p>curve of {equity.length} points</p> }));
const runPortfolio = vi.mocked(api.runPortfolio);

const metrics = (totalReturnPct: number, maxDDPct: number): MetricsDto =>
  ({ totalReturnPct, maxDDPct, cagrPct: 1, sharpe: 1, winRatePct: 50, profitFactor: 1, numTrades: 3 });

function renderPage(state?: CheckStart) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/backtest/portfolio', state }]}><PortfolioPage /></MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;
async function run(user: User) {
  await user.click(screen.getByRole('button', { name: 'Test together' }));
}
const cells = (table: string) => within(screen.getByRole('table', { name: table })).getAllByRole('row').slice(1)
  .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

beforeEach(() => { runPortfolio.mockReset(); });

describe('PortfolioPage', () => {
  it('sends the ticked rules and shows them together, alone, and their correlations', async () => {
    runPortfolio.mockResolvedValue({
      rules: [{ metrics: metrics(12, 30), error: null }, { metrics: null, error: 'history too short' }, { metrics: metrics(-4, 10), error: null }],
      correlations: [[1, null, -0.25], [null, null, null], [-0.25, null, 1]],
      withFirst: [null, null, { totalReturnPct: 4, maxDDPct: 8, sharpe: 1.3 }],
      combined: { metrics: { totalReturnPct: 4, maxDDPct: 8, sharpe: 0.7 }, equity: [{ time: 1, equity: 1 }, { time: 2, equity: 2 }] },
      buyAndHold: { metrics: metrics(15, 40), equity: [] },
    });
    const user = renderPage();
    // ticked out of order: sent in the order of the list
    await user.click(screen.getByRole('checkbox', { name: /Accumulation/ }));
    await user.click(screen.getByRole('checkbox', { name: /Moving average crossover/ }));
    await user.click(screen.getByRole('checkbox', { name: /Strong trend/ }));
    await run(user);

    expect(await screen.findByText('curve of 2 points')).toBeInTheDocument();
    const [sent] = runPortfolio.mock.calls[0]!;
    expect(sent).toMatchObject({ coin: 'BTC', interval: '1d', initialCapital: 10000, feeBps: 10 });
    expect(sent.rulesJson.map((text) => JSON.parse(text))).toEqual([EXAMPLE_RULES[0], EXAMPLE_RULES[6], EXAMPLE_RULES[8]]);

    const tile = (label: string) => screen.getByText(label).parentElement;
    expect(tile('Return together')).toHaveTextContent('4.00%');
    expect(tile('Return together')).toHaveTextContent('Holding: 15.00%');
    expect(tile('Max drawdown together')).toHaveTextContent('8.00%');
    expect(tile('Average correlation')).toHaveTextContent('-0.25');
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Alone, on average: 20.00%')).toBeInTheDocument();
    expect(screen.getByText(/fall together tomorrow/)).toBeInTheDocument();
    expect(screen.getByText(/history too short/)).toHaveTextContent('2. Strong trend (ADX): history too short');
    expect(cells('Correlations')).toEqual([
      ['1. Moving average crossover', '1.00', '—', '-0.25'],
      ['2. Strong trend (ADX)', '—', '—', '—'],
      ['3. Accumulation (OBV)', '-0.25', '—', '1.00'],
    ]);

    expect(cells('With the first strategy')).toEqual([
      ['1. Moving average crossover, alone', '12.00%', '30.00%', '1.00', '—'],
      ['3. Accumulation (OBV)', '4.00%', '8.00%', '1.30', 'Yes'],
    ]);

    // what is shown is the run, not the current form
    await user.clear(screen.getByLabelText(/^Asset/));
    expect(screen.getByText(/Capital on BTC/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Moving average crossover/ }));
    expect(cells('Result by strategy')[0]![0]).toBe('1. Moving average crossover');
  });

  it('opened from a report: runs on the market of that report, not on the default one', async () => {
    runPortfolio.mockResolvedValue({ rules: [], correlations: [], withFirst: [], combined: null, buyAndHold: null });
    const market: MarketFieldsValue = {
      coin: 'ETH', interval: '4h', beginDate: '2026-01-01', endDate: '2026-01-11', initialCapital: '5000', feeBps: '4', slippageBps: '2',
    };
    const user = renderPage({ rule: EXAMPLE_RULES[0]!, market });
    await user.click(screen.getByRole('checkbox', { name: /Accumulation/ }));
    await run(user);
    expect(runPortfolio.mock.calls[0]![0]).toMatchObject({
      coin: 'ETH', interval: '4h', initialCapital: 5000, feeBps: 4, slippageBps: 2,
      beginTime: Date.UTC(2026, 0, 1) / 1000, endTime: Date.UTC(2026, 0, 12) / 1000 - 1,
    });
  });

  it('opened with a rule: it is ticked first, and can join the ready-made ones up to ten', async () => {
    runPortfolio.mockResolvedValue({ rules: [], correlations: [], withFirst: [], combined: null, buyAndHold: null });
    const rule: Rule = { version: 1, long: { type: 'gt', left: { type: 'obv' }, right: { type: 'const', value: 0 } } };
    const user = renderPage({ rule });
    expect(screen.getByRole('checkbox', { name: 'My rule' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /first 10/ }));
    await run(user);
    await vi.waitFor(() => expect(runPortfolio).toHaveBeenCalled());
    const sent: unknown[] = runPortfolio.mock.calls[0]![0].rulesJson.map((text) => JSON.parse(text));
    expect(sent).toEqual([rule, ...EXAMPLE_RULES.slice(0, 9)]);
  });

  it('says which strategies were not paired because they never took a position', async () => {
    const answer = (withFirst: PortfolioResponse['withFirst']): PortfolioResponse => ({
      rules: [{ metrics: metrics(12, 30), error: null }, { metrics: metrics(0, 0), error: null }, { metrics: metrics(-4, 10), error: null }],
      correlations: [], withFirst, combined: null, buyAndHold: null,
    });
    runPortfolio.mockResolvedValueOnce(answer([null, null, { totalReturnPct: 4, maxDDPct: 8, sharpe: 1.3 }])).mockResolvedValueOnce(answer([null, null, null]));
    const user = renderPage();
    for (const name of [/Moving average crossover/, /Strong trend/, /Accumulation/]) await user.click(screen.getByRole('checkbox', { name }));
    await run(user);
    expect(await screen.findByText(/so not paired/)).toHaveTextContent('2. Strong trend (ADX).');
    await run(user);
    expect(await screen.findByText(/No pair to show/)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'With the first strategy' })).not.toBeInTheDocument();
  });

  it('nothing tested: the reasons, and no made-up figure', async () => {
    runPortfolio.mockResolvedValue({
      rules: [{ metrics: null, error: 'too short' }, { metrics: null, error: 'wiped out' }], correlations: [[null, null], [null, null]], withFirst: [], combined: null, buyAndHold: null,
    });
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: /first 10/ }));
    await run(user);
    expect(await screen.findByText(/wiped out/)).toBeInTheDocument();
    expect(screen.queryByText('Return together')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Correlations' })).not.toBeInTheDocument();
  });

  it('sends nothing with a single rule or an empty capital, and says why on the fields', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('checkbox', { name: /momentum/ }));
    await user.clear(screen.getByLabelText(/initial capital/i));
    await user.click(screen.getByRole('button', { name: 'Test together' }));
    expect(screen.getByText(/between 2 and 10 strategies/i)).toBeInTheDocument();
    expect(screen.getByText(/capital must be above zero/i)).toBeInTheDocument();
    expect(runPortfolio).not.toHaveBeenCalled();
    // the message goes away with the next choice
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByText(/between 2 and 10 strategies/i)).not.toBeInTheDocument();
  });

  it('shows a targeted message when the request fails', async () => {
    runPortfolio.mockRejectedValue(new HttpError(503, ''));
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: /first 10/ }));
    await run(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/i);
  });
});
