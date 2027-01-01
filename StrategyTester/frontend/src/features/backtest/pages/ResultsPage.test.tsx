import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { BacktestResponse, MetricsDto } from '../types';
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
const report: BacktestResponse = { metrics: metrics(12.5, 8), equity, trades: [], buyAndHold: { metrics: metrics(20, 30), equity } };

const renderPage = (state: BacktestResponse | null) => render(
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
    expect(screen.getByRole('heading', { name: 'Final capital: 112.50' })).toBeInTheDocument();
    expect(screen.getByText('2 points, no behind')).toBeInTheDocument();
    expect(screen.queryByText(/holding/i)).not.toBeInTheDocument();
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

  it('without a report, offers to run a backtest', () => {
    renderPage(null);
    expect(screen.getByRole('button', { name: 'Run a backtest' })).toBeInTheDocument();
  });
});
