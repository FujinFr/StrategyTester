import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatInstant } from '@/common/utils/format';
import { NEWCOMER, PROLIFIC } from '../utils/creator.fixtures';
import { CreatorPanel } from './CreatorPanel';

describe('CreatorPanel', () => {
  it('shows how many tokens are known, since when, and every measure', () => {
    render(<CreatorPanel creator={PROLIFIC} />);
    expect(screen.getByText('14 tokens connus')).toBeInTheDocument();
    expect(screen.getByText(formatInstant(PROLIFIC.observedSince))).toBeInTheDocument();
    expect(screen.getByText(`Ses derniers tokens, au ${formatInstant('2026-12-28T10:00:00.000Z')}`)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'rejetés par les filtres : 75 % (12 tokens analysés)',
      'score moyen : 61 sur 100 (3 tokens notés)',
      'plus de la moitié revendue en quelques minutes : pas assez de recul (2 sur 3 tokens)',
    ]);
  });

  it('gives no judgement on a creator without a past', () => {
    render(<CreatorPanel creator={NEWCOMER} />);
    expect(screen.getByText('1 token connu')).toBeInTheDocument();
    expect(screen.getByText(/pas assez de recul/i)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
