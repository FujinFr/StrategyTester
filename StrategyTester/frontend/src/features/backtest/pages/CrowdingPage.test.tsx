import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import { coin } from '../test/coin';
import CrowdingPage from './CrowdingPage';

vi.mock('../api/client');
vi.mock('@/common/components/charts/TimeSeriesChart/TimeSeriesChart', () => ({ TimeSeriesChart: () => <div data-testid="chart" /> }));
const fetchCoins = vi.mocked(api.fetchCoins);
const fetchOpenInterest = vi.mocked(api.fetchOpenInterest);

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CrowdingPage /></QueryClientProvider>,
);

beforeEach(() => {
  fetchCoins.mockReset();
  fetchOpenInterest.mockReset().mockResolvedValue({ isRecording: false, points: [] });
});

describe('CrowdingPage', () => {
  it('shows the crowded shorts, then the crowded longs', async () => {
    fetchCoins.mockResolvedValue([coin('BTC'), coin('FIL', { hourlyFundingRate: -0.0001 }), coin('GOAT', { hourlyFundingRate: 0.0002 })]);
    renderPage();
    expect(await screen.findByRole('row', { name: /FIL 88% \$5M 0\.5/ })).toBeInTheDocument();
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
    expect(screen.queryByText('Positions over time')).not.toBeInTheDocument();
  });

  it('shows the history of the most crowded asset, then of the one picked', async () => {
    const HOUR = 3_600;
    fetchCoins.mockResolvedValue([coin('BTC'), coin('FIL', { hourlyFundingRate: -0.0001 })]);
    fetchOpenInterest.mockImplementation(async (name) => ({
      isRecording: true,
      points: name === 'FIL' ? [{ time: 0, coins: 100, markPrice: 2 }, { time: 24 * HOUR, coins: 120, markPrice: 1.8 }] : [{ time: 0, coins: 5, markPrice: 9 }],
    }));
    renderPage();
    expect(await screen.findByText(/Open positions \+20\.0%, price -10\.0%/)).toBeInTheDocument();
    expect(screen.getByTestId('chart')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Asset'));
    await userEvent.click(screen.getByRole('option', { name: 'BTC' }));
    expect(await screen.findByText(/not enough hours recorded/i)).toBeInTheDocument();
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
  });

  it('says that the server records nothing, or that the history cannot be read, and keeps the list', async () => {
    fetchCoins.mockResolvedValue([coin('FIL', { hourlyFundingRate: -0.0001 })]);
    const { unmount } = renderPage();
    expect(await screen.findByText(/it has no database/i)).toBeInTheDocument();
    unmount();
    fetchOpenInterest.mockRejectedValue(new HttpError(503, ''));
    renderPage();
    expect(await screen.findByText('Service unavailable')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /FIL 88%/ })).toBeInTheDocument();
  });
});
