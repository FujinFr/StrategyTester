import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { BacktestResponse } from '../types';
import ConsistencyPanel from './ConsistencyPanel';

const at = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 1000;
const result = (over: Partial<BacktestResponse> = {}): BacktestResponse => ({
  metrics: { totalReturnPct: 21, cagrPct: 0, sharpe: 0, maxDDPct: 0, winRatePct: 0, profitFactor: 0, numTrades: 1 },
  equity: [{ time: at('2025-01-01'), equity: 100 }, { time: at('2025-01-31'), equity: 110 }, { time: at('2025-02-28'), equity: 121 }],
  trades: [{ side: 'LONG', entryTime: at('2025-01-01'), entryPrice: 1, exitTime: at('2025-02-28'), exitPrice: 1, returnPct: 21 }],
  ...over,
});

describe('ConsistencyPanel', () => {
  it('shows one row per year, its total first, a dash for the months outside the backtest', () => {
    render(<ConsistencyPanel result={result()} />);
    const row = within(screen.getByRole('table', { name: 'Return by month' })).getAllByRole('row')[1]!;
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toEqual(['2025', '21.0%', '10.0%', '10.0%', ...Array<string>(10).fill('—')]);
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });

  it('says it when all the gain comes from one trade', () => {
    render(<ConsistencyPanel result={result()} />);
    expect(screen.getByText('Without the best trade').parentElement).toHaveTextContent('0.00%');
  });

  it('has no figure to give without a trade', () => {
    render(<ConsistencyPanel result={result({ trades: [] })} />);
    expect(screen.getByText('Without the best trade').parentElement).toHaveTextContent('—');
  });
});
