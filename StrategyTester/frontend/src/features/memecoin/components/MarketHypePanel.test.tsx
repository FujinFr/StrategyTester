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
    expect(screen.getByRole('progressbar', { name: 'Hype du marché' })).toHaveAttribute('aria-valuenow', '62');
    expect(details()).toEqual([
      'prix du SOL : 12 % au-dessus de sa moyenne — 36 / 40 points',
      'tokens créés par heure : 37 % au-dessus de sa moyenne — 26 / 30 points',
      "volume moyen d'un token : non mesuré — 0 / 30 points",
    ]);
  });

  it('a score of 0 is a score; no score draws no gauge but still says why', () => {
    const { rerender } = render(<MarketHypePanel hype={{ ...HOT, score: 0 }} checkedAt={measuredAt} />);
    expect(screen.getByText('0 / 100')).toBeInTheDocument();
    rerender(<MarketHypePanel hype={TOO_EARLY} checkedAt={measuredAt} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(/pas encore de note/i)).toBeInTheDocument();
    expect(details()).toHaveLength(3);
  });

  it('says when the report is old', () => {
    const { rerender } = render(<MarketHypePanel hype={HOT} checkedAt={measuredAt + 15 * MINUTE} />);
    expect(screen.queryByText('Données anciennes')).not.toBeInTheDocument();
    rerender(<MarketHypePanel hype={HOT} checkedAt={measuredAt + 15 * MINUTE + 1} />);
    expect(screen.getByText('Données anciennes')).toBeInTheDocument();
  });

  it('says when nothing was ever measured', () => {
    render(<MarketHypePanel hype={null} checkedAt={measuredAt} />);
    expect(screen.getByText(/pas encore mesurée/i)).toBeInTheDocument();
  });
});
