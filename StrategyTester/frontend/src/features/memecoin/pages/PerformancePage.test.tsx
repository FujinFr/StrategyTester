import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

beforeEach(() => {
  fetchPerformance.mockReset();
});

describe('PerformancePage', () => {
  it('shows every figure in its unit: signed SOL, percents from bps, the profit factor as a ratio', async () => {
    fetchPerformance.mockResolvedValue(report);
    renderPage();
    expect(await screen.findByText('−1,2500 SOL')).toBeInTheDocument();
    expect(tile('PnL net')).toHaveClass('st-stat--down');
    expect(tile('Taux de réussite')).toHaveTextContent('36,66 %88 gagnante(s) · 150 perdante(s)');
    expect(tile('Gain moyen par position')).toHaveTextContent('−0,0052 SOL');
    expect(tile('Profit factor')).toHaveTextContent('0,82total gagné / total perdu');
    expect(tile('Drawdown max')).toHaveTextContent('15,80 %1,6000 SOL, sur 10,00 SOL de départ');
    expect(tile('Exposition max')).toHaveTextContent('0,5000 SOL');
    expect(tile('Hors résultats')).toHaveTextContent('1,5000 SOL4 graduée(s) · 11 sans prix de sortie');
    expect(tile('Encore ouvertes')).toHaveTextContent('7');
    expect(screen.getByText(new RegExp(formatInstant(report.computedAt)))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('warns when the sample is too small, and when stored positions could not be read', async () => {
    fetchPerformance.mockResolvedValue({ ...report, closedPositions: 12, isSampleTooSmall: true, unreadablePositions: 2 });
    renderPage();
    expect(await screen.findByText(/Échantillon trop petit : 12 position\(s\) clôturée\(s\) sur 100/)).toBeInTheDocument();
    expect(screen.getByText('Résultats partiels : 2 position(s) enregistrée(s) inexploitable(s).')).toBeInTheDocument();
  });

  it('a ratio that does not exist is "—", never 0', async () => {
    fetchPerformance.mockResolvedValue({ ...report, winRateBps: null, expectancyLamports: null, profitFactorBps: null });
    renderPage();
    await screen.findByText('Taux de réussite');
    expect(tile('Taux de réussite')).toHaveTextContent('—');
    expect(tile('Gain moyen par position')).toHaveTextContent('—');
    expect(tile('Profit factor')).toHaveTextContent('—aucune perte');
  });

  it('with nothing closed, the missing profit factor is not presented as "no loss"', async () => {
    fetchPerformance.mockResolvedValue({ ...report, closedPositions: 0, wins: 0, losses: 0, profitFactorBps: null });
    renderPage();
    await screen.findByText('Profit factor');
    expect(tile('Profit factor')).toHaveTextContent('—aucune position clôturée');
  });

  it('a 404 means "not computed yet": one request, a plain sentence, no error', async () => {
    fetchPerformance.mockRejectedValue(new HttpError(404, '{"detail":"No paper results yet"}'));
    renderPage();
    expect(await screen.findByText(/Aucun résultat calculé/)).toBeInTheDocument();
    expect(fetchPerformance).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('goes back to the portfolio', async () => {
    fetchPerformance.mockResolvedValue(report);
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: '← Portefeuille' }));
    expect(screen.getByText('portfolio page')).toBeInTheDocument();
  });
});
