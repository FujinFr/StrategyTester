import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { CurveSnapshotDto, SnapshotPageDto, TokenDetailDto } from '../types';
import { SCORED } from '../utils/assessment.fixtures';
import { PROLIFIC } from '../utils/creator.fixtures';
import TokenDetailPage from './TokenDetailPage';

// lightweight-charts needs a canvas, which jsdom does not have: the chart is replaced by a probe of its points.
vi.mock('@/common/components/charts/TimeSeriesChart/TimeSeriesChart', () => ({
  TimeSeriesChart: ({ points }: { points: Array<{ time: number; value: number }> }) => (
    <div data-testid="chart" data-values={points.map((p) => p.value).join(',')} data-times={points.map((p) => p.time).join(',')} />
  ),
}));
vi.mock('../api/memecoin.api');
const fetchToken = vi.mocked(api.fetchToken);
const fetchTokenHistory = vi.mocked(api.fetchTokenHistory);
const fetchTokenCreator = vi.mocked(api.fetchTokenCreator);
const fetchTweetVerifications = vi.mocked(api.fetchTweetVerifications);

const snapshot = (capturedAt: string, realSolReserves: string): CurveSnapshotDto => ({
  capturedAt, realSolReserves, virtualSolReserves: '30000000000', virtualTokenReserves: '1073000000000000',
  realTokenReserves: '793100000000000', isCurveComplete: false,
});
const detail = (latestSnapshot: CurveSnapshotDto | null): TokenDetailDto => ({
  mint: 'MINT1', name: 'Pepe Two', symbol: 'PEPE2', creator: 'CREATOR1', createdAt: '2026-12-01T10:15:00.000Z',
  status: 'quarantined', latestSnapshot,
});
const history = (items: CurveSnapshotDto[], nextCursor: string | null = null): SnapshotPageDto => ({ items, nextCursor });

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

function renderPage(mint = 'MINT1', state?: unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: `/memecoin/tokens/${mint}`, state }]}>
        <Where />
        <Routes>
          <Route path="/memecoin" element={<p>list page</p>} />
          <Route path="/memecoin/tokens/:mint" element={<TokenDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchToken.mockReset();
  fetchTokenHistory.mockReset();
  fetchTokenCreator.mockReset();
  fetchTokenCreator.mockResolvedValue(PROLIFIC);
  fetchTweetVerifications.mockReset();
  fetchTweetVerifications.mockResolvedValue({ items: [] });
});

describe('TokenDetailPage', () => {
  it('shows the token, its latest snapshot (exact amounts) and the history chart', async () => {
    fetchToken.mockResolvedValue(detail(snapshot('2026-12-01T10:20:00.000Z', '21300000')));
    fetchTokenHistory.mockResolvedValue(history([ // newest first, as the API serves it with order=desc
      snapshot('2026-12-01T10:20:00.000Z', '21300000'),
      snapshot('2026-12-01T10:16:00.000Z', '1000000000'),
    ]));
    renderPage();

    expect(await screen.findByText('Pepe Two (PEPE2)')).toBeInTheDocument();
    expect(screen.getByText('Quarantine')).toBeInTheDocument();
    expect(screen.getByText('CREATOR1')).toBeInTheDocument();
    expect(screen.getByText('0.0213 SOL')).toBeInTheDocument(); // real SOL of the latest snapshot
    expect(screen.getByText('30.0000 SOL')).toBeInTheDocument(); // virtual SOL
    const chart = await screen.findByTestId('chart');
    expect(chart.dataset.values).toBe('27.958993,27.958993'); // the price comes first, in lamports per token
    await userEvent.setup().click(screen.getByRole('button', { name: 'Real SOL' }));
    expect(chart.dataset.values).toBe('1,0.0213'); // chronological: the last point is the latestSnapshot (0.0213 SOL)
    const times = (chart.dataset.times ?? '').split(',').map(Number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(fetchToken).toHaveBeenCalledWith('MINT1');
    expect(fetchTokenHistory).toHaveBeenCalledWith('MINT1', { cursor: undefined, order: 'desc' }); // newest first
  });

  it('says what to make of the token first', async () => {
    fetchToken.mockResolvedValue({ ...detail(null), assessment: SCORED });
    fetchTokenHistory.mockResolvedValue(history([]));
    renderPage();
    const heading = await screen.findByRole('heading', { name: 'What to make of it' });
    expect(screen.getAllByRole('heading', { level: heading.tagName === 'H2' ? 2 : 3 })[0]).toBe(heading);
    expect(screen.getByText('The creator sold 60% of their tokens.')).toBeInTheDocument();
  });

  it('a token without snapshot says so and the history is empty (no chart)', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockResolvedValue(history([]));
    renderPage();
    expect(await screen.findByText(/no snapshot of the curve/i)).toBeInTheDocument();
    expect(await screen.findByText(/no history yet/i)).toBeInTheDocument();
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument();
  });

  it('shows a loader while the token loads', async () => {
    fetchToken.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(screen.getByRole('progressbar', { name: /loading the token/i })).toBeInTheDocument();
  });

  it('an unknown mint (404) is a clean "not found" state, with a way back, and no history request', async () => {
    fetchToken.mockRejectedValue(new HttpError(404, JSON.stringify({ detail: 'Token not found' })));
    const user = userEvent.setup();
    renderPage('UNKNOWN');
    expect(await screen.findByRole('heading', { name: 'Token not found' })).toBeInTheDocument();
    expect(screen.getByText(/No token matches/)).toHaveTextContent('UNKNOWN');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchTokenHistory).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /back to the tokens/i }));
    expect(await screen.findByText('list page')).toBeInTheDocument();
  });

  it('a string that is not an address (400) is the same "not found" state', async () => {
    fetchToken.mockRejectedValue(new HttpError(400, JSON.stringify({ detail: 'mint must be a Solana address' })));
    renderPage('nope');
    expect(await screen.findByRole('heading', { name: 'Token not found' })).toBeInTheDocument();
  });

  it('any other failure is an error banner, not a 404', async () => {
    fetchToken.mockRejectedValue(new HttpError(500, 'boom'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error (500)');
    expect(screen.queryByRole('heading', { name: 'Token not found' })).not.toBeInTheDocument();
  });

  it('a failing history keeps the token and shows its own error', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockRejectedValue(new HttpError(503, JSON.stringify({ detail: 'db down' })));
    renderPage();
    expect(await screen.findByText('Pepe Two (PEPE2)')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('db down');
  });

  it('"Load more history" goes back in time: the older page is added on the left of the same chart', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory
      .mockResolvedValueOnce(history([snapshot('2026-12-01T10:05:00.000Z', '2000000000')], 'cursor-1'))
      .mockResolvedValueOnce(history([snapshot('2026-12-01T10:00:00.000Z', '1000000000')], null));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Real SOL' }));
    expect((await screen.findByTestId('chart')).dataset.values).toBe('2');
    expect(screen.queryByText(/start of the history/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /load more history/i }));
    await waitFor(() => expect(screen.getByTestId('chart').dataset.values).toBe('1,2'));
    expect(fetchTokenHistory).toHaveBeenLastCalledWith('MINT1', { cursor: 'cursor-1', order: 'desc' });
    expect(screen.queryByRole('button', { name: /load more history/i })).not.toBeInTheDocument();
    // the last page was loaded: the end is announced and takes the focus the button left
    expect(screen.getByText("Start of the history reached.")).toHaveFocus();
  });

  it('the back button leads to the list', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockResolvedValue(history([]));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /back to the tokens/i }));
    expect(await screen.findByText('list page')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/memecoin$/);
  });

  it('the back button keeps the status filter of the list the user came from', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockResolvedValue(history([]));
    const user = userEvent.setup();
    renderPage('MINT1', { status: 'rejected' });
    await user.click(await screen.findByRole('button', { name: /back to the tokens/i }));
    expect(await screen.findByText('list page')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin?status=rejected');
  });

  it('the "not found" state also goes back to the filtered list', async () => {
    fetchToken.mockRejectedValue(new HttpError(404, ''));
    const user = userEvent.setup();
    renderPage('NOPE', { status: 'watched' });
    expect(await screen.findByText('Token not found')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /back to the tokens/i }));
    expect(await screen.findByText('list page')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin?status=watched');
  });

  it('shows the verified tweets of the token, and keeps the rest when they cannot be read', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockResolvedValue(history([]));
    fetchTweetVerifications.mockResolvedValueOnce({ items: [{
      id: '1', tweetId: '20', account: 'jack', mint: 'MINT1', status: 'done', verdict: 'unverifiable', reasons: ['ne cite pas le token'],
      author: 'jack', postedAt: null, requestedAt: '2026-12-23T10:00:00.000Z', checkedAt: '2026-12-23T10:00:02.000Z',
    }] });
    const { unmount } = renderPage();
    expect(await screen.findByText('Unverifiable')).toBeInTheDocument();
    expect(fetchTweetVerifications).toHaveBeenCalledWith('MINT1');
    unmount();

    fetchTweetVerifications.mockRejectedValue(new HttpError(500, 'boom'));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Pepe Two (PEPE2)')).toBeInTheDocument();
  });

  it('shows the past of the creator, and keeps the rest when it cannot be read', async () => {
    fetchToken.mockResolvedValue(detail(null));
    fetchTokenHistory.mockResolvedValue(history([]));
    const { unmount } = renderPage();
    expect(await screen.findByText('14 known tokens')).toBeInTheDocument();
    expect(fetchTokenCreator).toHaveBeenCalledWith('MINT1');
    unmount();

    fetchTokenCreator.mockRejectedValue(new HttpError(500, 'boom'));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Pepe Two (PEPE2)')).toBeInTheDocument();
  });

  it('a refresh that fails keeps the token and its history on screen, and the reading becomes old', async () => {
    const minuteAgo = new Date(Date.now() - 59_500).toISOString();
    fetchToken.mockResolvedValueOnce(detail(snapshot(minuteAgo, '1000000000'))).mockRejectedValue(new HttpError(500, 'boom'));
    fetchTokenHistory.mockResolvedValue(history([snapshot(minuteAgo, '1000000000')]));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderPage();
      expect(await screen.findByTestId('chart')).toBeInTheDocument();
      expect(screen.queryByText('Stale data')).not.toBeInTheDocument();
      const asked = fetchTokenHistory.mock.calls.length;
      await vi.advanceTimersByTimeAsync(65_000);
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('Stale data')).toBeInTheDocument();
      expect(screen.getByTestId('chart')).toBeInTheDocument();
      expect(fetchTokenHistory.mock.calls.length).toBeGreaterThan(asked);
    } finally {
      vi.useRealTimers();
    }
  });
});
