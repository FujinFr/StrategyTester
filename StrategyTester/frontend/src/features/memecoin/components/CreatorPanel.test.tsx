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

  it('says who else names the X account of the token', () => {
    const { container, rerender } = render(<CreatorPanel creator={PROLIFIC} />);
    expect(container).toHaveTextContent('Compte X annoncé : @lamiscope. Aussi annoncé par 3 autres créateurs (5 tokens)');
    rerender(<CreatorPanel creator={{ ...PROLIFIC, xAccount: { handle: 'lamiscope', otherCreators: 1, otherTokens: 1 } }} />);
    expect(container).toHaveTextContent('Aussi annoncé par 1 autre créateur (1 token)');
    rerender(<CreatorPanel creator={{ ...PROLIFIC, xAccount: { handle: 'lamiscope', otherCreators: 0, otherTokens: 0 } }} />);
    expect(container).toHaveTextContent("@lamiscope. Aucun autre créateur connu ne l'annonce.");
    rerender(<CreatorPanel creator={NEWCOMER} />);
    expect(container).toHaveTextContent('Aucun compte X connu pour ce token.');
  });

  it('gives no judgement on a creator without a past', () => {
    render(<CreatorPanel creator={NEWCOMER} />);
    expect(screen.getByText('1 token connu')).toBeInTheDocument();
    expect(screen.getByText(/pas assez de recul/i)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
