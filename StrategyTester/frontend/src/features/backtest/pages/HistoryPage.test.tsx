import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryOwnerContext } from '../context/history-owner';
import { historyKey, readHistory } from '../utils/history';
import BacktesterPage from './BacktesterPage';
import HistoryPage from './HistoryPage';

const metrics = { totalReturnPct: 12.5, cagrPct: 1, sharpe: 1, maxDDPct: 8, winRatePct: 50, profitFactor: 1, numTrades: 4 };
const answer = () => new Response(JSON.stringify({ metrics, equity: [], trades: [] }));

function ResultsStub() {
  return <pre data-testid="state">{JSON.stringify(useLocation().state)}</pre>;
}

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryOwnerContext.Provider value="u1">
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/backtest" element={<BacktesterPage />} />
            <Route path="/backtest/history" element={<HistoryPage />} />
            <Route path="/results" element={<ResultsStub />} />
          </Routes>
        </MemoryRouter>
      </HistoryOwnerContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('HistoryPage', () => {
  it('lists a backtest that was run, and opens its report again with the same rule and market', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer());
    const user = userEvent.setup();
    const run = renderAt('/backtest');
    await user.click(screen.getByRole('button', { name: 'Run the backtest' }));
    const first = JSON.parse((await screen.findByTestId('state')).textContent ?? '');
    run.unmount();

    renderAt('/backtest/history');
    expect(screen.getByText('Crossover of the 10 and 30 candle averages')).toBeInTheDocument();
    expect(screen.getByText('12.50%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Open Crossover/ }));
    expect(JSON.parse((await screen.findByTestId('state')).textContent ?? '')).toEqual(first);
    expect(spy.mock.calls[1]?.[0]).toBe('/api/backtest/rule');
  });

  it('a backtest that fails is not listed; an empty list says what it is for', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 503 }));
    const run = renderAt('/backtest');
    await userEvent.click(screen.getByRole('button', { name: 'Run the backtest' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    run.unmount();
    renderAt('/backtest/history');
    expect(screen.getByRole('heading', { name: 'No past test yet' })).toBeInTheDocument();
  });

  it('clears the list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer());
    const run = renderAt('/backtest');
    await userEvent.click(screen.getByRole('button', { name: 'Run the backtest' }));
    await screen.findByTestId('state');
    run.unmount();
    renderAt('/backtest/history');
    await userEvent.click(screen.getByRole('button', { name: 'Clear the list' }));
    expect(screen.getByRole('heading', { name: 'No past test yet' })).toBeInTheDocument();
    expect(readHistory(historyKey('u1'))).toEqual([]);
  });
});
