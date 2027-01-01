import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { PortfolioDto, PositionDto, PositionPageDto, PositionStatus } from '../types';
import PortfolioPage from './PortfolioPage';

vi.mock('../api/memecoin.api');
const fetchPortfolio = vi.mocked(api.fetchPortfolio);
const fetchPositions = vi.mocked(api.fetchPositions);

const portfolio: PortfolioDto = {
  initialCapitalLamports: '10000000000', realizedPnlLamports: '-22000000', skippedPositions: 0,
  openPositions: 1, closedPositions: 2, unevaluablePositions: 1, unrealizedPnlLamports: null, maxDrawdownPct: null,
};
const position = (n: number, status: PositionStatus = 'closed', exit: string | null = '78000000'): PositionDto => ({
  id: `id${n}`, mint: `Mint${n}AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, strategy: 'baseline', status, openedAt: '2026-12-01T10:00:00.000Z',
  closedAt: exit === null ? null : '2026-12-01T10:30:00.000Z', entrySolLamports: '100000000', tokensQty: '3000000000',
  exitSolLamports: exit, exitReason: exit === null ? null : 'stopLoss', unevaluableReason: null, decisionReasons: [],
});
const page = (items: PositionDto[], nextCursor: string | null = null): PositionPageDto => ({ items, nextCursor });

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}
function DetailStub() {
  const { id } = useParams();
  const location = useLocation();
  return (
    <>
      <output data-testid="detail-id">{id}</output>
      <output data-testid="detail-state">{JSON.stringify(location.state)}</output>
    </>
  );
}

function renderPage(url = '/memecoin/portfolio') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes>
          <Route path="/memecoin/portfolio" element={<PortfolioPage />} />
          <Route path="/memecoin/positions/:id" element={<DetailStub />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rowsOf = () => within(screen.getByRole('table', { name: 'Positions' })).getAllByRole('row').slice(1);

beforeEach(() => {
  fetchPortfolio.mockReset();
  fetchPositions.mockReset();
});

describe('PortfolioPage', () => {
  it('shows the portfolio tiles: exact signed PnL, "—" while no current price', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('−0.0220 SOL')).toBeInTheDocument();
    expect(screen.getByText('10.00 SOL')).toBeInTheDocument();
    expect(screen.getByText('no current price yet')).toBeInTheDocument();
    expect(screen.getByText('realised drawdown: see Paper results')).toBeInTheDocument();
    expect(screen.getByText('1 open · 2 closed · 1 not valued')).toBeInTheDocument();
  });

  it('warns that the realised PnL is partial when closed positions could not be summed', async () => {
    fetchPortfolio.mockResolvedValue({ ...portfolio, skippedPositions: 2 });
    fetchPositions.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('Partial PnL: 2 closed position(s) without a readable amount')).toBeInTheDocument();
  });

  it('once a current price exists: signed latent PnL, drawdown, and no "no price" hint', async () => {
    fetchPortfolio.mockResolvedValue({ ...portfolio, unrealizedPnlLamports: '5000000', maxDrawdownPct: 12.5 });
    fetchPositions.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('+0.0050 SOL')).toBeInTheDocument();
    expect(screen.getByText('12.50%')).toBeInTheDocument();
    expect(screen.queryByText('no current price yet')).not.toBeInTheDocument();
  });

  it('one row per position with its exact PnL; an open one shows "—"', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValue(page([position(1), position(2, 'open', null)]));
    renderPage();
    await screen.findByRole('table', { name: 'Positions' });
    const [closed, open] = rowsOf();
    // The loss is coloured as a loss, the sign stays in the text.
    expect(within(closed!).getByText('−0.0220 SOL')).toHaveClass('st-badge--down');
    expect(within(closed!).getByText('Stop loss')).toBeInTheDocument();
    expect(within(open!).getByText('Open')).toBeInTheDocument();
    expect(within(open!).getAllByText('—')).toHaveLength(2);
  });

  it('the status filter is read from and written to the URL, and refetches', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValue(page([position(1)]));
    renderPage('/memecoin/portfolio?status=closed');
    await screen.findByRole('table', { name: 'Positions' });
    expect(fetchPositions).toHaveBeenCalledWith({ strategy: 'baseline', status: 'closed', cursor: undefined });
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'unevaluable');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/portfolio?status=unevaluable'));
    expect(fetchPositions).toHaveBeenLastCalledWith({ strategy: 'baseline', status: 'unevaluable', cursor: undefined });
  });

  it('the strategy is chosen in the URL, keeps the status filter, and changes both the portfolio and the list', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValue(page([position(1)]));
    renderPage('/memecoin/portfolio?status=closed');
    expect(await screen.findByRole('button', { name: 'Buy everything' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/portfolio?status=closed&strategy=filtered'));
    expect(fetchPortfolio).toHaveBeenLastCalledWith('filtered');
    expect(fetchPositions).toHaveBeenLastCalledWith({ strategy: 'filtered', status: 'closed', cursor: undefined });
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    expect(screen.getByRole('button', { name: 'Filtered' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('an unknown status in the URL means no filter', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValue(page([]));
    renderPage('/memecoin/portfolio?status=bogus');
    await screen.findByText(/^No position\./);
    expect(fetchPositions).toHaveBeenCalledWith({ strategy: 'baseline', status: undefined, cursor: undefined });
  });

  it('"Load more" asks the next cursor and appends', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    fetchPositions.mockResolvedValueOnce(page([position(1)], 'c1')).mockResolvedValueOnce(page([position(2)]));
    renderPage();
    await screen.findByRole('table', { name: 'Positions' });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(rowsOf()).toHaveLength(2));
    expect(fetchPositions).toHaveBeenLastCalledWith({ strategy: 'baseline', status: undefined, cursor: 'c1' });
  });

  it('opening a position goes to its detail, the id encoded, the filter handed over for the way back', async () => {
    fetchPortfolio.mockResolvedValue(portfolio);
    // Without encodeURIComponent, /memecoin/positions/a/b would not match positions/:id.
    fetchPositions.mockResolvedValue(page([{ ...position(1), id: 'a/b' }]));
    renderPage('/memecoin/portfolio?status=closed');
    await screen.findByRole('table', { name: 'Positions' });
    await userEvent.click(within(rowsOf()[0]!).getByRole('button'));
    expect(await screen.findByTestId('detail-id')).toHaveTextContent('a/b');
    expect(screen.getByTestId('detail-state')).toHaveTextContent('{"strategy":"baseline","status":"closed"}');
  });

  it('each failing query shows its own error, the other part still renders', async () => {
    fetchPortfolio.mockRejectedValue(new HttpError(503, '{"detail":"db down"}'));
    fetchPositions.mockResolvedValue(page([position(1)]));
    renderPage();
    expect(await screen.findByText('Service unavailable')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Positions' })).toBeInTheDocument();
  });
});
