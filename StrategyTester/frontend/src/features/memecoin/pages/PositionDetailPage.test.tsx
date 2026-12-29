import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { PositionDetailDto } from '../types';
import PositionDetailPage from './PositionDetailPage';

vi.mock('../api/memecoin.api');
const fetchPosition = vi.mocked(api.fetchPosition);

const detail: PositionDetailDto = {
  id: 'p1', mint: 'MintAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', status: 'closed', openedAt: '2026-12-01T10:00:05.000Z',
  closedAt: '2026-12-01T10:20:05.000Z', entrySolLamports: '100000000', tokensQty: '3500000000', exitSolLamports: '150000000',
  exitReason: 'takeProfit', unevaluableReason: null, decisionReasons: ['score 82', 'liquidité suffisante'],
  trades: [
    { id: 't1', side: 'buy', at: '2026-12-01T10:00:05.000Z', solLamports: '100000000', tokens: '3500000000', curveSnapshotAt: '2026-12-01T10:00:03.000Z', reasons: ['signal'] },
    { id: 't2', side: 'sell', at: '2026-12-01T10:20:05.000Z', solLamports: '150000000', tokens: '3500000000', curveSnapshotAt: '2026-12-01T10:20:01.000Z', reasons: [] },
  ],
};

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

const dd = (label: string) => screen.getByText(label).nextElementSibling;

function renderPage(id = 'p1', state?: unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: `/memecoin/positions/${id}`, state }]}>
        <Where />
        <Routes>
          <Route path="/memecoin/positions/:id" element={<PositionDetailPage />} />
          <Route path="/memecoin/portfolio" element={<p>portfolio</p>} />
          <Route path="/memecoin/tokens/:mint" element={<p>token</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchPosition.mockReset();
});

describe('PositionDetailPage', () => {
  it('summary with the exact PnL, exit reason and decision reasons', async () => {
    fetchPosition.mockResolvedValue(detail);
    renderPage();
    expect(await screen.findByText('+0,0500 SOL')).toHaveClass('st-badge--up');
    expect(screen.getByRole('heading', { name: 'Position sur Mint…AAAA' })).toBeInTheDocument();
    expect(screen.getByText('Take profit')).toBeInTheDocument();
    expect(screen.getByText('score 82 · liquidité suffisante')).toBeInTheDocument();
    expect(fetchPosition).toHaveBeenCalledWith('p1');
  });

  it('the executions show the snapshot instant the price came from (the latency)', async () => {
    fetchPosition.mockResolvedValue(detail);
    renderPage();
    const table = await screen.findByRole('table', { name: 'Exécutions' });
    const [buy, sell] = within(table).getAllByRole('row').slice(1);
    expect(within(buy!).getByText('Achat')).toBeInTheDocument();
    // Seconds shown: executed at :05 on the snapshot of :03 — at the minute both would read 11:00.
    expect(within(buy!).getByText('01/12/2026 11:00:05')).toBeInTheDocument();
    expect(within(buy!).getByText('01/12/2026 11:00:03')).toBeInTheDocument();
    expect(within(sell!).getByText('Vente')).toBeInTheDocument();
    expect(within(sell!).getByText('—')).toBeInTheDocument();
  });

  it('a loss is exact, signed and coloured as a loss', async () => {
    fetchPosition.mockResolvedValue({ ...detail, exitSolLamports: '78000000', exitReason: 'stopLoss' });
    renderPage();
    expect(await screen.findByText('−0,0220 SOL')).toHaveClass('st-badge--down');
  });

  it('an open position has no PnL and no exit', async () => {
    fetchPosition.mockResolvedValue({ ...detail, status: 'open', closedAt: null, exitSolLamports: null, exitReason: null, trades: [] });
    renderPage();
    expect(await screen.findByText('Ouverte')).toBeInTheDocument();
    expect(dd('PnL')).toHaveTextContent('—');
    expect(dd('Raison de sortie')).toHaveTextContent('—');
    expect(dd('Reçu à la sortie')).toHaveTextContent('—');
    expect(screen.getByText('Aucune exécution.')).toBeInTheDocument();
  });

  it('the mint links to its token page', async () => {
    fetchPosition.mockResolvedValue(detail);
    renderPage();
    await userEvent.click(await screen.findByRole('link', { name: detail.mint }));
    expect(screen.getByTestId('where')).toHaveTextContent(`/memecoin/tokens/${detail.mint}`);
  });

  it('"back" returns to the filtered list the user came from', async () => {
    fetchPosition.mockResolvedValue(detail);
    renderPage('p1', { status: 'unevaluable' });
    await screen.findByText('+0,0500 SOL');
    await userEvent.click(screen.getByRole('button', { name: 'Retour au portefeuille' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/portfolio?status=unevaluable');
  });

  it('a malformed id (400) is "not found" too', async () => {
    fetchPosition.mockRejectedValue(new HttpError(400, ''));
    renderPage('not-an-object-id');
    expect(await screen.findByText('Position introuvable')).toBeInTheDocument();
  });

  it('unknown id (404): a clean state with the way back', async () => {
    fetchPosition.mockRejectedValue(new HttpError(404, ''));
    renderPage('nope');
    expect(await screen.findByText('Position introuvable')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retour au portefeuille' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/portfolio');
  });

  it('a server error is a French banner, not the "not found" state', async () => {
    fetchPosition.mockRejectedValue(new HttpError(500, ''));
    renderPage();
    expect(await screen.findByText('Erreur du serveur (500)')).toBeInTheDocument();
    expect(screen.queryByText('Position introuvable')).not.toBeInTheDocument();
  });
});
