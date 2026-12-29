import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { REJECTED, SCORED } from '../utils/assessment.fixtures';
import { AssessmentPanel } from './AssessmentPanel';

const tile = (label: string) => screen.getByText(label).parentElement?.textContent ?? '';
const sentences = (list: string) => within(screen.getByRole('list', { name: list })).getAllByRole('listitem').map((item) => item.textContent);

describe('AssessmentPanel', () => {
  it('explains the score: parts, cap, strengths, risks and what is missing', () => {
    render(<AssessmentPanel assessment={SCORED} />);
    expect(tile('Score')).toContain('60 / 100');
    expect(tile('Score')).toContain('68 before the cap');
    expect(tile('Safety')).toContain('30 / 35');
    expect(screen.getByText('Medium confidence')).toBeInTheDocument();
    expect(sentences('Risks')).toEqual(['Critical: the creator sold 60% of their tokens', 'few sellers']);
    expect(sentences('Not measured')).toEqual(['round-trip volume']);
    expect(screen.getByText('Provisional verdict')).toBeInTheDocument();
  });

  it('a stopped token shows why, and no score', () => {
    render(<AssessmentPanel assessment={REJECTED} />);
    expect(sentences('Reasons for the status')).toEqual(['creator share: 30% (10% at most)']);
    expect(screen.getByText(/did not pass the filters/)).toBeInTheDocument();
    expect(screen.queryByText('Score')).not.toBeInTheDocument();
  });

  it('says when no verdict was given yet', () => {
    render(<AssessmentPanel assessment={null} />);
    expect(screen.getByText(/no analysis yet/i)).toBeInTheDocument();
  });
});
