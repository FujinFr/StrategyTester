import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { OpportunityDto } from '../types';
import { HOT } from '../utils/hype.fixtures';
import { SCORED } from '../utils/assessment.fixtures';
import OpportunitiesPage from './OpportunitiesPage';

vi.mock('../api/memecoin.api');
const fetchOpportunities = vi.mocked(api.fetchOpportunities);
const fetchMarketHype = vi.mocked(api.fetchMarketHype);

const opportunity = (n: number): OpportunityDto => ({
  mint: `Mint${n}`, name: `Name ${n}`, symbol: `SYM${n}`, creator: 'creator', createdAt: '2026-12-24T10:00:00.000Z', status: 'watched', assessment: SCORED,
});

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

function renderPage(url = '/memecoin/opportunities') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes>
          <Route path="/memecoin/opportunities" element={<OpportunitiesPage />} />
          <Route path="*" element={<p>other page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rows = () => within(screen.getByRole('table', { name: 'Opportunités' })).getAllByRole('row').slice(1);

beforeEach(() => {
  fetchOpportunities.mockReset();
  fetchMarketHype.mockReset().mockResolvedValue(HOT);
});

describe('OpportunitiesPage', () => {
  it('shows each token with its score, and opens it', async () => {
    fetchOpportunities.mockResolvedValue({ items: [opportunity(1), opportunity(2)], nextCursor: null });
    renderPage();
    await screen.findByRole('table', { name: 'Opportunités' });
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent('60');
    expect(rows()[0]).toHaveTextContent('Confiance moyenne');
    await userEvent.setup().click(screen.getByRole('button', { name: 'SYM2' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/tokens/Mint2');
  });

  it('keeps the minimum score in the URL and asks the API for it', async () => {
    fetchOpportunities.mockResolvedValue({ items: [], nextCursor: null });
    renderPage('/memecoin/opportunities?minScore=50');
    expect(await screen.findByText(/aucun token n'a passé/i)).toBeInTheDocument();
    expect(fetchOpportunities).toHaveBeenLastCalledWith({ minScore: 50, cursor: undefined });
    await userEvent.setup().selectOptions(screen.getByLabelText('Score'), '80');
    expect(screen.getByTestId('where')).toHaveTextContent('?minScore=80');
    expect(fetchOpportunities).toHaveBeenLastCalledWith({ minScore: 80, cursor: undefined });
  });

  it('"Charger plus" adds the next page', async () => {
    fetchOpportunities
      .mockResolvedValueOnce({ items: [opportunity(1)], nextCursor: 'cursor-1' })
      .mockResolvedValueOnce({ items: [opportunity(2)], nextCursor: null });
    renderPage();
    await userEvent.setup().click(await screen.findByRole('button', { name: /charger plus/i }));
    expect(await screen.findByRole('button', { name: 'SYM2' })).toBeInTheDocument();
    expect(fetchOpportunities).toHaveBeenLastCalledWith({ minScore: undefined, cursor: 'cursor-1' });
  });

  it('shows the hype of the market', async () => {
    fetchOpportunities.mockResolvedValue({ items: [opportunity(1)], nextCursor: null });
    renderPage();
    expect(await screen.findByText('62 / 100')).toBeInTheDocument();
  });

  it('a hype never computed is said, without an error', async () => {
    fetchOpportunities.mockResolvedValue({ items: [opportunity(1)], nextCursor: null });
    fetchMarketHype.mockRejectedValue(new HttpError(404, '{}'));
    renderPage();
    expect(await screen.findByText(/pas encore mesurée/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a hype that fails does not hide the opportunities', async () => {
    fetchOpportunities.mockResolvedValue({ items: [opportunity(1)], nextCursor: null });
    fetchMarketHype.mockRejectedValue(new HttpError(503, JSON.stringify({ detail: 'hype down' })));
    renderPage();
    expect(await screen.findByRole('button', { name: 'SYM1' })).toBeInTheDocument();
    // after the three retries (1 + 2 + 4 s)
    expect(await screen.findByRole('alert', {}, { timeout: 9_000 })).toHaveTextContent('hype down');
  }, 12_000);

  it('the score filter keeps its label above "Tous"', async () => {
    fetchOpportunities.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();
    expect(await screen.findByText('Score', { selector: 'label' })).toHaveAttribute('data-shrink', 'true');
  });

  it('shows the error of the API', async () => {
    fetchOpportunities.mockRejectedValue(new HttpError(503, JSON.stringify({ detail: 'database down' })));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('database down');
  });
});
