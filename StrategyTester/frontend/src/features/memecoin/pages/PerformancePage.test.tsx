import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import { formatInstant } from '@/common/utils/format';
import * as api from '../api/memecoin.api';
import type { PerformanceDto } from '../types';
import PerformancePage from './PerformancePage';

vi.mock('../api/memecoin.api');
const fetchPerformance = vi.mocked(api.fetchPerformance);

const report: PerformanceDto = {
  computedAt: '2026-12-01T10:00:00.000Z', initialCapitalLamports: '10000000000', openPositions: 7, closedPositions: 240,
  graduatedPositions: 4, unpricedPositions: 11, unreadablePositions: 0, wins: 88, losses: 150, netPnlLamports: '-1250000000',
  winRateBps: 3666, expectancyLamports: '-5208333', profitFactorBps: 8200, maxDrawdownLamports: '1600000000', maxDrawdownBps: 1580,
  peakExposureLamports: '500000000', unresolvedLamports: '1500000000', isSampleTooSmall: false, minClosedPositions: 100,
};

function renderPage() {
  // No `retry: false` here: the hook decides by itself that a 404 is not retried.
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/memecoin/performance']}>
        <Routes>
          <Route path="/memecoin/performance" element={<PerformancePage />} />
          <Route path="/memecoin/portfolio" element={<p>portfolio page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The whole tile (label, value, hint) of a metric. */
const tile = (label: string): HTMLElement => screen.getByText(label).parentElement as HTMLElement;

const notComputed = () => new HttpError(404, '{"detail":"No paper results yet"}');

/** The report of each strategy; the filtered one has none unless given. */
function serve(baseline: PerformanceDto | Error, filtered: PerformanceDto | Error = notComputed()) {
  fetchPerformance.mockImplementation((strategy) => {
    const answer: PerformanceDto | Error = strategy === 'baseline' ? baseline : filtered;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
}

beforeEach(() => {
  fetchPerformance.mockReset();
});

describe('PerformancePage', () => {
  it('shows every figure in its unit: signed SOL, percents from bps, the profit factor as a ratio', async () => {
    serve(report);
    renderPage();
    expect(await screen.findByText('−1.2500 SOL')).toBeInTheDocument();
    expect(tile('Net PnL')).toHaveClass('st-stat--down');
    expect(tile('Win rate')).toHaveTextContent('36.66%88 won · 150 lost');
    expect(tile('Average gain per position')).toHaveTextContent('−0.0052 SOL');
    expect(tile('Profit factor')).toHaveTextContent('0.82total won / total lost');
    expect(tile('Max drawdown')).toHaveTextContent('15.80%1.6000 SOL, from 10.00 SOL at the start');
    expect(tile('Max exposure')).toHaveTextContent('0.5000 SOL');
    expect(tile('Left out of the results')).toHaveTextContent('1.5000 SOL4 graduated · 11 without an exit price');
    expect(tile('Still open')).toHaveTextContent('7');
    expect(screen.getByText(new RegExp(formatInstant(report.computedAt)))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says what the figures mean and how the simulator trades', async () => {
    serve(report);
    renderPage();
    expect(await screen.findByText('Loses money')).toBeInTheDocument();
    expect(screen.getByText(/^At \+50%, at −25%/)).toBeInTheDocument();
    expect(screen.getByText(/every new token, good or bad/)).toBeInTheDocument();
  });

  it('warns when the sample is too small, and when stored positions could not be read', async () => {
    serve({ ...report, closedPositions: 12, isSampleTooSmall: true, unreadablePositions: 2 });
    renderPage();
    expect(await screen.findByText(/^12 of the 100 closed positions needed/)).toBeInTheDocument();
    expect(screen.getByText('Partial results: 2 stored position(s) could not be read.')).toBeInTheDocument();
  });

  it('a ratio that does not exist is "—", never 0', async () => {
    serve({ ...report, winRateBps: null, expectancyLamports: null, profitFactorBps: null });
    renderPage();
    await screen.findByText('Win rate');
    expect(tile('Win rate')).toHaveTextContent('—');
    expect(tile('Average gain per position')).toHaveTextContent('—');
    expect(tile('Profit factor')).toHaveTextContent('—no loss');
  });

  it('with nothing closed, the missing profit factor is not presented as "no loss"', async () => {
    serve({ ...report, closedPositions: 0, wins: 0, losses: 0, profitFactorBps: null });
    renderPage();
    await screen.findByText('Profit factor');
    expect(tile('Profit factor')).toHaveTextContent('—no closed position');
  });

  it('a 404 means "not computed yet": one request per strategy, a plain sentence, no error', async () => {
    serve(notComputed());
    renderPage();
    await waitFor(() => expect(screen.getAllByText(/No result yet/)).toHaveLength(2));
    expect(fetchPerformance.mock.calls).toEqual([['baseline'], ['filtered']]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('compares the two strategies per position, one row each', async () => {
    serve(report, { ...report, closedPositions: 110, netPnlLamports: '220000000', expectancyLamports: '2000000' });
    renderPage();
    expect(await screen.findByText('The filters help')).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Strategies compared' })).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[1]?.textContent)).toEqual(['240', '110']);
  });

  it('a strategy without results or in error never hides the other, and nothing is compared', async () => {
    serve(new HttpError(400, '{"detail":"bad"}'), report);
    renderPage();
    expect(await screen.findByText('Loses money')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Do the filters help?')).not.toBeInTheDocument();
  });
});
