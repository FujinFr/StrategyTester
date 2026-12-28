import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import type { MetricsDto, Rule } from '../types';
import { EXAMPLE_RULES } from '../utils/example-rules';
import PortfolioPage from './PortfolioPage';

vi.mock('../api/client');
vi.mock('../components/EquityChart', () => ({ default: ({ equity }: { equity: unknown[] }) => <p>courbe de {equity.length} points</p> }));
const runPortfolio = vi.mocked(api.runPortfolio);

const metrics = (totalReturnPct: number, maxDDPct: number): MetricsDto =>
  ({ totalReturnPct, maxDDPct, cagrPct: 1, sharpe: 1, winRatePct: 50, profitFactor: 1, numTrades: 3 });

function renderPage(state?: { rule: Rule }) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/backtest/portfolio', state }]}><PortfolioPage /></MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;
async function fillAndRun(user: User) {
  await user.type(screen.getByLabelText(/capital initial/i), '10000');
  await user.type(screen.getByLabelText(/frais/i), '10');
  await user.click(screen.getByRole('button', { name: 'Tester ensemble' }));
}
const cells = (table: string) => within(screen.getByRole('table', { name: table })).getAllByRole('row').slice(1)
  .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

beforeEach(() => { runPortfolio.mockReset(); });

describe('PortfolioPage', () => {
  it('sends the ticked rules and shows them together, alone, and their correlations', async () => {
    runPortfolio.mockResolvedValue({
      rules: [{ metrics: metrics(12, 30), error: null }, { metrics: null, error: 'history too short' }, { metrics: metrics(-4, 10), error: null }],
      correlations: [[1, null, -0.25], [null, null, null], [-0.25, null, 1]],
      combined: { metrics: { totalReturnPct: 4, maxDDPct: 8, sharpe: 0.7 }, equity: [{ time: 1, equity: 1 }, { time: 2, equity: 2 }] },
    });
    const user = renderPage();
    // ticked out of order: sent in the order of the list
    await user.click(screen.getByRole('checkbox', { name: /Accumulation/ }));
    await user.click(screen.getByRole('checkbox', { name: /Croisement de moyennes/ }));
    await user.click(screen.getByRole('checkbox', { name: /Tendance forte/ }));
    await fillAndRun(user);

    expect(await screen.findByText('courbe de 2 points')).toBeInTheDocument();
    const [sent] = runPortfolio.mock.calls[0]!;
    expect(sent).toMatchObject({ coin: 'BTC', interval: '1d', initialCapital: 10000, feeBps: 10 });
    expect(sent.rulesJson.map((text) => JSON.parse(text))).toEqual([EXAMPLE_RULES[0], EXAMPLE_RULES[6], EXAMPLE_RULES[8]]);

    const tile = (label: string) => screen.getByText(label).parentElement;
    expect(tile('Rendement ensemble')).toHaveTextContent('4,00 %');
    expect(tile('Max drawdown ensemble')).toHaveTextContent('8,00 %');
    expect(tile('Corrélation moyenne')).toHaveTextContent('-0,25');
    expect(screen.getByText('2 sur 3')).toBeInTheDocument();
    expect(screen.getByText('Seules, en moyenne : 20,00 %')).toBeInTheDocument();
    expect(screen.getByText(/chuter ensemble demain/)).toBeInTheDocument();
    expect(screen.getByText(/history too short/)).toHaveTextContent('2. Tendance forte (ADX) : history too short');
    expect(cells('Corrélations')).toEqual([
      ['1. Croisement de moyennes', '1,00', '—', '-0,25'],
      ['2. Tendance forte (ADX)', '—', '—', '—'],
      ['3. Accumulation (OBV)', '-0,25', '—', '1,00'],
    ]);

    // what is shown is the run, not the current form
    await user.clear(screen.getByLabelText(/Actif \(perp/));
    expect(screen.getByText(/Courbe du capital sur BTC/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Croisement de moyennes/ }));
    expect(cells('Résultat par stratégie')[0]![0]).toBe('1. Croisement de moyennes');
  });

  it('opened with a rule: it is ticked first, and can join the ready-made ones up to ten', async () => {
    runPortfolio.mockResolvedValue({ rules: [], correlations: [], combined: null });
    const rule: Rule = { version: 1, long: { type: 'gt', left: { type: 'obv' }, right: { type: 'const', value: 0 } } };
    const user = renderPage({ rule });
    expect(screen.getByRole('checkbox', { name: 'Ma règle' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /10 premières/ }));
    await fillAndRun(user);
    await vi.waitFor(() => expect(runPortfolio).toHaveBeenCalled());
    const sent: unknown[] = runPortfolio.mock.calls[0]![0].rulesJson.map((text) => JSON.parse(text));
    expect(sent).toEqual([rule, ...EXAMPLE_RULES.slice(0, 9)]);
  });

  it('nothing tested: the reasons, and no made-up figure', async () => {
    runPortfolio.mockResolvedValue({
      rules: [{ metrics: null, error: 'too short' }, { metrics: null, error: 'wiped out' }], correlations: [[null, null], [null, null]], combined: null,
    });
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: /10 premières/ }));
    await fillAndRun(user);
    expect(await screen.findByText(/wiped out/)).toBeInTheDocument();
    expect(screen.queryByText('Rendement ensemble')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Corrélations' })).not.toBeInTheDocument();
  });

  it('sends nothing with a single rule or an empty capital, and says why on the fields', async () => {
    const user = renderPage();
    await user.click(screen.getByRole('checkbox', { name: /Momentum/ }));
    await user.click(screen.getByRole('button', { name: 'Tester ensemble' }));
    expect(screen.getByText(/entre 2 et 10 stratégies/i)).toBeInTheDocument();
    expect(screen.getByText(/capital strictement positif/i)).toBeInTheDocument();
    expect(runPortfolio).not.toHaveBeenCalled();
    // the message goes away with the next choice
    await user.click(screen.getByRole('button', { name: 'Tout décocher' }));
    expect(screen.queryByText(/entre 2 et 10 stratégies/i)).not.toBeInTheDocument();
  });

  it('shows a targeted message when the request fails', async () => {
    runPortfolio.mockRejectedValue(new HttpError(503, ''));
    const user = renderPage();
    await user.click(screen.getByRole('button', { name: /10 premières/ }));
    await fillAndRun(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/indisponible/i);
  });
});
