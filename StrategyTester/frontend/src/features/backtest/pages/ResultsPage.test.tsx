import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { BacktestReport, MetricsDto } from '../types';
import ResultsPage from './ResultsPage';

vi.mock('@/common/components/charts/TimeSeriesChart/TimeSeriesChart', () => ({
  TimeSeriesChart: ({ points, reference }: { points: unknown[]; reference?: unknown[] }) => (
    <p>{`${points.length} points, ${reference?.length ?? 'no'} behind`}</p>
  ),
}));

const metrics = (totalReturnPct: number, maxDDPct: number): MetricsDto => (
  { totalReturnPct, cagrPct: 1, sharpe: 1, maxDDPct, winRatePct: 50, profitFactor: 1, numTrades: 2 }
);
const equity = [{ time: 86_400, equity: 100 }, { time: 172_800, equity: 112.5 }];
const trade = { side: 'LONG' as const, entryTime: 86_400, entryPrice: 1, exitTime: 172_800, exitPrice: 1.125, returnPct: 12.5 };
const report: BacktestReport = { metrics: metrics(12.5, 8), equity, trades: [trade], buyAndHold: { metrics: metrics(20, 30), equity } };

const renderPage = (state: BacktestReport | null) => render(
  <MemoryRouter initialEntries={[{ pathname: '/results', state }]}><ResultsPage /></MemoryRouter>,
);

describe('ResultsPage', () => {
  it('sets the strategy against buying and holding: a sentence, the figures, a second line', () => {
    renderPage(report);
    expect(screen.getByText(/earned 7\.50 points less than buying at the start and holding\. Its largest drop was 8\.00%, against 30\.00%/)).toBeInTheDocument();
    expect(screen.getByText('Holding: 20.00%')).toBeInTheDocument();
    expect(screen.getByText('2 points, 2 behind')).toBeInTheDocument();
  });

  it('still opens a report kept by the browser from before the comparison existed', () => {
    renderPage({ ...report, buyAndHold: undefined });
    expect(screen.getByRole('heading', { name: '100 became 113' })).toBeInTheDocument();
    expect(screen.getByText('2 points, no behind')).toBeInTheDocument();
    expect(screen.queryByText(/holding/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Check it further')).not.toBeInTheDocument(); // no rule to open the tools with
    expect(screen.queryByText('Funding')).not.toBeInTheDocument();
  });

  it('shows the funding apart: paid by one, received by the other', () => {
    renderPage({ ...report, funding: { strategy: { paid: -27.94, totalReturnPct: 12.78 }, buyAndHold: { paid: 464.9, totalReturnPct: 15.35 }, error: null } });
    expect(screen.getByText('Funding received')).toBeInTheDocument();
    expect(screen.getByText('27.94')).toBeInTheDocument();
    expect(screen.getByText('Holding: 464.90 paid')).toBeInTheDocument();
    expect(screen.getByText('12.78%')).toBeInTheDocument();
    expect(screen.getByText('Holding: 15.35%')).toBeInTheDocument();
  });

  it('says why the funding is not counted, never a zero', () => {
    renderPage({ ...report, funding: { strategy: null, buyAndHold: null, error: 'Run the backtest again in a minute.' } });
    expect(screen.getByText(/Not counted in this report\. Run the backtest again in a minute\./)).toBeInTheDocument();
    expect(screen.queryByText(/Funding (paid|received)/)).not.toBeInTheDocument();
  });

  it('says what was tested, and opens the other tools with the same rule', async () => {
    const rule = { version: 1, long: { type: 'obv' } };
    const market = { coin: 'ETH', interval: '4h' as const, initialCapital: 100, feeBps: 10, slippageBps: 5, beginTime: 0, endTime: 172_800 };
    const Tool = () => <pre>{JSON.stringify(useLocation().state)}</pre>;
    render(
      <MemoryRouter initialEntries={[{ pathname: '/results', state: { ...report, tested: { name: 'Mine', rule, market } } }]}>
        <Routes><Route path="/results" element={<ResultsPage />} /><Route path="/backtest/compare" element={<Tool />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Mine on ETH, 4h candles, 01/01/1970 to 03/01/1970, fees 10 bps, slippage 5 bps.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try it on other assets' }));
    expect(screen.getByText(JSON.stringify({
      rule,
      market: { coin: 'ETH', interval: '4h', beginDate: '1970-01-01', endDate: '1970-01-03', initialCapital: '100', feeBps: '10', slippageBps: '5' },
    }))).toBeInTheDocument();
  });

  it('without a report, offers the past tests', () => {
    renderPage(null);
    expect(screen.getByRole('button', { name: 'See past tests' })).toBeInTheDocument();
  });
});
