import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { WatchedWalletDto } from '../types';
import { PURCHASE, UNCLASSIFIED, UNKNOWN_TOKEN } from '../utils/wallet-trades.fixtures';
import { backLink } from '../utils/tokens';
import MyBuysPage from './MyBuysPage';

vi.mock('../api/memecoin.api');
const fetchWatchedWallets = vi.mocked(api.fetchWatchedWallets);
const fetchWalletTrades = vi.mocked(api.fetchWalletTrades);

const wallet = (address: string, deactivatedAt: string | null = null): WatchedWalletDto => ({
  address, active: deactivatedAt === null, createdAt: '2026-12-20T10:00:00.000Z', deactivatedAt,
});

function Token() {
  return <p>back to {backLink(useLocation().state).path}</p>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/memecoin/my-buys']}>
        <Routes>
          <Route path="/memecoin" element={<p>list page</p>} />
          <Route path="/memecoin/tokens/:mint" element={<Token />} />
          <Route path="/memecoin/my-buys" element={<MyBuysPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rows = () => within(screen.getByRole('table', { name: 'Portefeuilles suivis' })).getAllByRole('row').slice(1);

beforeEach(() => {
  fetchWatchedWallets.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  fetchWalletTrades.mockReset().mockResolvedValue({ items: [], nextCursor: null });
});

describe('MyBuysPage', () => {
  it('lists the purchases with what the system thinks of them', async () => {
    fetchWalletTrades.mockResolvedValue({ items: [PURCHASE, UNKNOWN_TOKEN, UNCLASSIFIED], nextCursor: null });
    renderPage();
    const table = await screen.findByRole('table', { name: 'Achats détectés' });
    const [known, unknown, unclassified] = within(table).getAllByRole('row').slice(1);
    for (const text of ['0,5000 SOL', '60/100', 'Surveillé', 'Authentique', 'Douteux']) expect(within(known!).getByText(text)).toBeInTheDocument();
    expect(within(unknown!).getByText('25,00 $')).toBeInTheDocument();
    expect(within(unknown!).queryByRole('button')).toBeNull(); // no page for a token that was never stored
    expect(within(unclassified!).getByText('Non compté comme achat : plusieurs tokens reçus')).toBeInTheDocument();
  });

  it('opens the token, which knows the way back', async () => {
    fetchWalletTrades.mockResolvedValue({ items: [PURCHASE], nextCursor: null });
    renderPage();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'PEPE2' }));
    expect(await screen.findByText('back to /memecoin/my-buys')).toBeInTheDocument();
  });

  it('shows the wallets even when the purchases fail', async () => {
    fetchWalletTrades.mockRejectedValue(new HttpError(404, 'no route'));
    fetchWatchedWallets.mockResolvedValue({ items: [wallet('WalletA')], nextCursor: null });
    renderPage();
    expect(await screen.findByText('WalletA')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('lists the watched wallets, a removed one marked as such', async () => {
    fetchWatchedWallets.mockResolvedValue({ items: [wallet('WalletA'), wallet('WalletB', '2026-12-21T09:30:00.000Z')], nextCursor: null });
    renderPage();
    await screen.findByText('WalletA');
    expect(within(rows()[0]!).getByText('Suivi')).toBeInTheDocument();
    expect(within(rows()[1]!).getByText('Retiré')).toBeInTheDocument();
  });

  it('loads the next page after the first one', async () => {
    fetchWatchedWallets
      .mockResolvedValueOnce({ items: [wallet('WalletA')], nextCursor: 'next' })
      .mockResolvedValueOnce({ items: [wallet('WalletB')], nextCursor: null });
    renderPage();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Charger plus' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(fetchWatchedWallets).toHaveBeenLastCalledWith({ cursor: 'next' });
  });

  it('says when there is none, and shows a failure as an error', async () => {
    fetchWatchedWallets.mockResolvedValueOnce({ items: [], nextCursor: null });
    const { unmount } = renderPage();
    expect(await screen.findByText('Aucun portefeuille suivi.')).toBeInTheDocument();
    unmount();
    fetchWatchedWallets.mockRejectedValue(new HttpError(500, 'boom'));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('goes back to the tokens', async () => {
    fetchWatchedWallets.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();
    await userEvent.setup().click(screen.getByRole('button', { name: /tous les tokens/i }));
    expect(await screen.findByText('list page')).toBeInTheDocument();
  });
});
