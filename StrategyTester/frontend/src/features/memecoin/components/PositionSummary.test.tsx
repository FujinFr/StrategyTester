import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { PositionDetailDto } from '../types';
import { PositionSummary } from './PositionSummary';

const closed: PositionDetailDto = {
  id: 'p1', mint: 'MINT/1', strategy: 'baseline', status: 'closed', openedAt: '2026-12-01T10:00:05.000Z', closedAt: '2026-12-01T10:20:05.000Z',
  entrySolLamports: '100000000', tokensQty: '3500000000', exitSolLamports: '150000000', exitReason: 'takeProfit', unevaluableReason: null,
  decisionReasons: ['score 82', 'healthy curve'], trades: [],
};

function renderSummary(position: PositionDetailDto) {
  return render(<MemoryRouter><PositionSummary position={position} /></MemoryRouter>);
}

/** The value cell that follows a label. */
const valueOf = (label: string): HTMLElement => screen.getByText(label).nextElementSibling as HTMLElement;

describe('PositionSummary', () => {
  it('a closed position: exact amounts, signed PnL, exit reason, joined decision reasons', () => {
    renderSummary(closed);
    expect(within(valueOf('PnL')).getByText(/\+0.0500/)).toBeInTheDocument();
    expect(valueOf('Exit reason')).toHaveTextContent('Take profit');
    expect(valueOf('Reasons for the decision')).toHaveTextContent('score 82 · healthy curve');
  });

  it('an unevaluable position says why its sale has no price', () => {
    renderSummary({ ...closed, status: 'unevaluable', exitSolLamports: null, exitReason: 'unevaluable', unevaluableReason: 'staleCurve' });
    expect(valueOf('Exit reason')).toHaveTextContent('Not valued: curve data too old');
  });

  it('the mint links to its token page, encoded as a path segment', () => {
    renderSummary(closed);
    expect(screen.getByRole('link', { name: 'MINT/1' })).toHaveAttribute('href', '/memecoin/tokens/MINT%2F1');
  });

  it('an open position has no exit: dashes instead of amounts, no PnL', () => {
    renderSummary({ ...closed, status: 'open', closedAt: null, exitSolLamports: null, exitReason: null, decisionReasons: [] });
    expect(valueOf('Closed (local time)')).toHaveTextContent('—');
    expect(valueOf('Received at the exit')).toHaveTextContent('—');
    expect(valueOf('PnL')).toHaveTextContent('—');
    expect(valueOf('Exit reason')).toHaveTextContent('—');
    expect(valueOf('Reasons for the decision')).toHaveTextContent('—');
  });
});
