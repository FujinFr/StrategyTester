import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { BacktestResponse } from '../types';
import LuckPanel from './LuckPanel';

const same = (count: number, returnPct: number): BacktestResponse => ({
  metrics: { totalReturnPct: 22, cagrPct: 0, sharpe: 0, maxDDPct: 0, winRatePct: 0, profitFactor: 0, numTrades: count },
  equity: [],
  trades: Array.from({ length: count }, (_, i) => (
    { side: 'LONG', entryTime: i, entryPrice: 1, exitTime: i + 1, exitPrice: 1, returnPct }
  )),
});

describe('LuckPanel', () => {
  it('shows the range of results', () => {
    render(<LuckPanel result={same(20, 1)} />);
    expect(screen.getByText('Redraws that lose money').parentElement).toHaveTextContent('0%');
    expect(screen.getByText('Bad case').parentElement).toHaveTextContent('22.02%');
    expect(screen.getByText('This backtest: 22.00%')).toBeInTheDocument();
    expect(screen.getByText('Drop to be ready for').parentElement).toHaveTextContent('0.00%');
  });

  it('says why nothing is measured with too few trades', () => {
    render(<LuckPanel result={same(3, 1)} />);
    expect(screen.getByText(/at least 20 trades, and this backtest has 3\./)).toBeInTheDocument();
    expect(screen.queryByText('Bad case')).not.toBeInTheDocument();
  });

  it('does not blame the number of trades when a return is unreadable', () => {
    render(<LuckPanel result={same(25, NaN)} />);
    expect(screen.getByText('Not measured: the return of some trades cannot be used.')).toBeInTheDocument();
  });
});
