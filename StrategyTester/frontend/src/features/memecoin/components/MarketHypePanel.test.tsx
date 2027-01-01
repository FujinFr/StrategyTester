import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HOT, TOO_EARLY } from '../utils/hype.fixtures';
import { MarketHypePanel } from './MarketHypePanel';

const MINUTE = 60_000;
const measuredAt: number = Date.parse(HOT.computedAt);
const details = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('MarketHypePanel', () => {
  it('shows the score and what each measure brings', () => {
    render(<MarketHypePanel hype={HOT} checkedAt={measuredAt} />);
    expect(screen.getByText('62 / 100')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Market hype' })).toHaveAttribute('aria-valuenow', '62');
    expect(details()).toEqual([
      'SOL price: 12% above its average — 36 / 40 points',
      'tokens created per hour: 37% above its average — 26 / 30 points',
      "average volume of a token: not measured — 0 / 30 points",
    ]);
  });

  it.each([[61, /busier than usual/], [60, /close to a usual market/], [40, /close to a usual market/], [39, /quieter than usual/]])(
    'says what a score of %i means', (score, meaning) => {
      render(<MarketHypePanel hype={{ ...HOT, score }} checkedAt={measuredAt} />);
      expect(screen.getByText(meaning)).toBeInTheDocument();
    },
  );

  it('a score of 0 is a score; no score draws no gauge but still says why', () => {
    const { rerender } = render(<MarketHypePanel hype={{ ...HOT, score: 0 }} checkedAt={measuredAt} />);
    expect(screen.getByText('0 / 100')).toBeInTheDocument();
    rerender(<MarketHypePanel hype={TOO_EARLY} checkedAt={measuredAt} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(/no score yet/i)).toBeInTheDocument();
    expect(details()).toHaveLength(3);
  });

  it('says when the report is old', () => {
    const { rerender } = render(<MarketHypePanel hype={HOT} checkedAt={measuredAt + 15 * MINUTE} />);
    expect(screen.queryByText('Stale data')).not.toBeInTheDocument();
    rerender(<MarketHypePanel hype={HOT} checkedAt={measuredAt + 15 * MINUTE + 1} />);
    expect(screen.getByText('Stale data')).toBeInTheDocument();
  });

  it('says when nothing was ever measured', () => {
    render(<MarketHypePanel hype={null} checkedAt={measuredAt} />);
    expect(screen.getByText(/not measured yet/i)).toBeInTheDocument();
  });
});
