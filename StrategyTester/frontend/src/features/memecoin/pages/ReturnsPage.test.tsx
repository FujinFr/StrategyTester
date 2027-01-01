import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import { RETURNS } from '../utils/returns.fixtures';
import ReturnsPage from './ReturnsPage';

vi.mock('../api/memecoin.api');
const fetchReturns = vi.mocked(api.fetchReturns);

function renderPage() {
  render(<QueryClientProvider client={new QueryClient()}><ReturnsPage /></QueryClientProvider>);
}

// braces: a function returned to beforeEach would be run as a clean-up
beforeEach(() => { fetchReturns.mockReset().mockResolvedValue(RETURNS); });

describe('ReturnsPage', () => {
  it('compares the verdicts, and a price never read is not "0"', async () => {
    renderPage();
    expect(await screen.findByText('Approved tokens do better')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Paper eligible +6.20% +3.10% — —' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Rejected -4.50% -18.50% — —' })).toBeInTheDocument();
  });

  it('shows the tokens behind a figure, at the time chosen', async () => {
    renderPage();
    expect(await screen.findByRole('row', { name: 'Paper eligible 22 of 40 5 of 40 7 3' })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: '1 h' }));
    expect(screen.getByRole('row', { name: 'Rejected — — 0 4' })).toBeInTheDocument();
  });

  it('a 404 is "not yet", asked once', async () => {
    fetchReturns.mockRejectedValue(new HttpError(404, JSON.stringify({ detail: 'No returns computed yet' })));
    renderPage();
    expect(await screen.findByText(/Nothing counted yet/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchReturns).toHaveBeenCalledTimes(1);
  });
});
