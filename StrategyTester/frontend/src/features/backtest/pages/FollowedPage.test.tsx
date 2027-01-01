import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HistoryOwnerContext } from '../context/history-owner';
import type { BacktestReport, FollowResponse, TestedStrategy } from '../types';
import { followedKey, MAX_FOLLOWED, readFollowed, toFollowed, writeFollowed } from '../utils/followed';
import FollowedPage from './FollowedPage';
import ResultsPage from './ResultsPage';

vi.mock('@/common/components/charts/TimeSeriesChart/TimeSeriesChart', () => ({
  TimeSeriesChart: ({ points, reference }: { points: unknown[]; reference?: unknown[] }) => <p>{`${points.length} points, ${reference?.length ?? 'no'} behind`}</p>,
}));

const KEY = followedKey('u1');
const tested: TestedStrategy = {
  name: 'Mine', rule: { version: 1, long: { type: 'obv' } },
  market: { coin: 'ETH', interval: '1d', initialCapital: 100, feeBps: 10, slippageBps: 0, beginTime: 0, endTime: 172_800 },
};
const metrics = { totalReturnPct: 1, cagrPct: 1, sharpe: 1, maxDDPct: 1, winRatePct: 50, profitFactor: 1, numTrades: 1 };
const report: BacktestReport = { metrics, equity: [], trades: [], tested };
const DAY = 86_400;
const curve = [1, 2, 3].map((day) => ({ time: day * DAY, equity: 100 + day }));
const standing: FollowResponse = {
  price: 0.00001234, returnPct: 4.5, holdingPct: -2, equity: curve, holdingEquity: curve,
  position: { side: 'SHORT', entryTime: 2 * DAY, entryPrice: 0.0000125, returnPct: 1.25 },
  trades: [{ side: 'LONG', entryTime: DAY, entryPrice: 1, exitTime: 2 * DAY, exitPrice: 1.1, returnPct: 9.9 }],
};
const answer = (body: object, status = 200) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status }));

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HistoryOwnerContext.Provider value="u1">
        <MemoryRouter initialEntries={[{ pathname: path, state: path === '/results' ? report : null }]}>
          <Routes>
            <Route path="/results" element={<ResultsPage />} />
            <Route path="/backtest/live" element={<FollowedPage />} />
          </Routes>
        </MemoryRouter>
      </HistoryOwnerContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it('follows a strategy from its report, then shows where it stands', async () => {
  const spy = answer(standing);
  renderAt('/results');
  await userEvent.click(screen.getByRole('button', { name: 'Follow it from now' }));
  expect(screen.getByText('You follow it.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'See followed strategies' }));

  expect(await screen.findByText('Short since 03/01/1970 00:00 UTC at 0.0000125: 1.25% if closed now.')).toBeInTheDocument();
  expect(screen.getByText('4.50%')).toBeInTheDocument();
  expect(screen.getByText('Holding: -2.00%')).toBeInTheDocument();
  expect(screen.getByText('0.00001234')).toBeInTheDocument();
  expect(screen.getByText('3 points, 3 behind')).toBeInTheDocument();
  expect(screen.getByText('9.90%')).toBeInTheDocument();
  const [url, init] = spy.mock.calls[0]!;
  expect(url).toBe('/api/backtest/rule/follow');
  expect(JSON.parse(String(init?.body))).toEqual({ coin: 'ETH', interval: '1d', feeBps: 10, slippageBps: 0, ruleJson: JSON.stringify(tested.rule), since: expect.any(Number) });
});

it('says when it is out of the market, and draws no line of two points', async () => {
  writeFollowed(KEY, [toFollowed(tested, new Date())]);
  answer({ ...standing, position: null, trades: [], equity: curve.slice(1), holdingEquity: curve.slice(1) });
  renderAt('/backtest/live');
  expect(await screen.findByText(/^Out of the market/)).toBeInTheDocument();
  expect(screen.queryByText(/behind$/)).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('shows why a strategy cannot be read, and lets the user stop it', async () => {
  writeFollowed(KEY, [toFollowed(tested, new Date())]);
  answer({ detail: 'Follow the strategy again to start from today.', engineCode: -1 }, 400);
  renderAt('/backtest/live');
  expect(await screen.findByText(/Follow the strategy again/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Stop following Mine on ETH' }));
  expect(screen.getByRole('heading', { name: 'You follow no strategy yet' })).toBeInTheDocument();
  expect(readFollowed(KEY)).toEqual([]);
});

it('does not ask again for a strategy that was refused', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    writeFollowed(KEY, [toFollowed(tested, new Date())]);
    const spy = answer({ detail: 'no', engineCode: -1 }, 400);
    renderAt('/backtest/live');
    await screen.findByText('no');
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('refuses one more than the limit', async () => {
  const other = (coin: string) => toFollowed({ ...tested, market: { ...tested.market, coin } }, new Date());
  writeFollowed(KEY, Array.from({ length: MAX_FOLLOWED }, (_, i) => other(`C${i}`)));
  renderAt('/results');
  await userEvent.click(screen.getByRole('button', { name: 'Follow it from now' }));
  expect(screen.getByText(`You already follow ${MAX_FOLLOWED} strategies. Stop one first.`)).toBeInTheDocument();
  expect(readFollowed(KEY)).toHaveLength(MAX_FOLLOWED);
});
