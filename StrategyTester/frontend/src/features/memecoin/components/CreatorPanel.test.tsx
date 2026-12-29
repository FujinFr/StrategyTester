import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatInstant } from '@/common/utils/format';
import { XContactsContext } from '../context/x-contacts';
import { NEWCOMER, PROLIFIC } from '../utils/creator.fixtures';
import { CreatorPanel } from './CreatorPanel';

describe('CreatorPanel', () => {
  it('shows how many tokens are known, since when, and every measure', () => {
    render(<CreatorPanel creator={PROLIFIC} />);
    expect(screen.getByText('14 known tokens')).toBeInTheDocument();
    expect(screen.getByText(formatInstant(PROLIFIC.observedSince))).toBeInTheDocument();
    expect(screen.getByText(`Their latest tokens, as of ${formatInstant('2026-12-28T10:00:00.000Z')}`)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'rejected by the filters: 75% (12 tokens analysed)',
      'average score: 61 out of 100 (3 tokens scored)',
      'more than half sold back within minutes: not enough history (2 of 3 tokens)',
    ]);
  });

  it('says who else names the X account of the token', () => {
    const { container, rerender } = render(<CreatorPanel creator={PROLIFIC} />);
    expect(container).toHaveTextContent('X account announced: @lamiscope. Also announced by 3 other creators (5 tokens)');
    rerender(<CreatorPanel creator={{ ...PROLIFIC, xAccount: { handle: 'lamiscope', otherCreators: 1, otherTokens: 1 } }} />);
    expect(container).toHaveTextContent('Also announced by 1 other creator (1 token)');
    rerender(<CreatorPanel creator={{ ...PROLIFIC, xAccount: { handle: 'lamiscope', otherCreators: 0, otherTokens: 0 } }} />);
    expect(container).toHaveTextContent("@lamiscope. No other known creator announces it.");
    rerender(<CreatorPanel creator={NEWCOMER} />);
    expect(container).toHaveTextContent('No X account known for this token.');
  });

  it('says that the X account is a contact of the user, and that it proves nothing', () => {
    const { container, rerender } = render(<CreatorPanel creator={PROLIFIC} />);
    expect(container).not.toHaveTextContent('In your X contacts');
    rerender(<XContactsContext.Provider value={new Set(['lamiscope'])}><CreatorPanel creator={PROLIFIC} /></XContactsContext.Provider>);
    expect(container).toHaveTextContent('In your X contacts Anyone can name an account');
  });

  it('gives no judgement on a creator without a past', () => {
    render(<CreatorPanel creator={NEWCOMER} />);
    expect(screen.getByText('1 known token')).toBeInTheDocument();
    expect(screen.getByText(/not enough history/i)).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
