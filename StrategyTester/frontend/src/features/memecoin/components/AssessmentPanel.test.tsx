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
    expect(tile('Score')).toContain('68 avant plafond');
    expect(tile('Sécurité')).toContain('30 / 35');
    expect(screen.getByText('Confiance moyenne')).toBeInTheDocument();
    expect(sentences('Risques')).toEqual(['Critique : le créateur a vendu 60 % de ses tokens', 'peu de vendeurs']);
    expect(sentences('Non mesuré')).toEqual(['volume en allers-retours']);
    expect(screen.getByText('Verdict provisoire')).toBeInTheDocument();
  });

  it('a stopped token shows why, and no score', () => {
    render(<AssessmentPanel assessment={REJECTED} />);
    expect(sentences('Raisons du statut')).toEqual(['part du créateur : 30 % (10 % au plus)']);
    expect(screen.getByText(/n'a pas passé les filtres/)).toBeInTheDocument();
    expect(screen.queryByText('Score')).not.toBeInTheDocument();
  });

  it('says when no verdict was given yet', () => {
    render(<AssessmentPanel assessment={null} />);
    expect(screen.getByText(/aucune analyse/i)).toBeInTheDocument();
  });
});
