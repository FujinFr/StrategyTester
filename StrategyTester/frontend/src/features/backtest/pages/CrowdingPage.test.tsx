import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import { coin } from '../test/coin';
import CrowdingPage from './CrowdingPage';

vi.mock('../api/client');
const fetchCoins = vi.mocked(api.fetchCoins);

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CrowdingPage /></QueryClientProvider>,
);

beforeEach(() => fetchCoins.mockReset());

describe('CrowdingPage', () => {
  it('shows the crowded shorts, then the crowded longs', async () => {
    fetchCoins.mockResolvedValue([coin('BTC'), coin('FIL', { hourlyFundingRate: -0.0001 }), coin('GOAT', { hourlyFundingRate: 0.0002 })]);
    renderPage();
    expect(await screen.findByRole('row', { name: /FIL 88% \$5.0M 0\.5/ })).toBeInTheDocument();
    expect(screen.queryByText('GOAT')).not.toBeInTheDocument();
    expect(screen.getByText(/a short squeeze/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Longs' }));
    expect(screen.getByText('GOAT')).toBeInTheDocument();
    expect(screen.queryByText('FIL')).not.toBeInTheDocument();
    expect(screen.queryByText('BTC')).not.toBeInTheDocument();
  });

  it('says that there is none, and that the source is down', async () => {
    fetchCoins.mockResolvedValueOnce([coin('BTC')]);
    const { unmount } = renderPage();
    expect(await screen.findByText(/no asset in this case/i)).toBeInTheDocument();
    unmount();
    fetchCoins.mockRejectedValueOnce(new HttpError(503, ''));
    renderPage();
    expect(await screen.findByRole('alert', { name: '' })).toBeInTheDocument();
    expect(screen.queryByText(/no asset in this case/i)).not.toBeInTheDocument();
  });
});
