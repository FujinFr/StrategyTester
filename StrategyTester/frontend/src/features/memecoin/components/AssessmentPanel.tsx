// AssessmentPanel — the latest verdict on a token: when, why, its score, and every measure behind it.
import { Stack } from '@mui/material';
import { Badge } from '@/common/components';
import { formatInstantSeconds } from '@/common/utils/format';
import type { AssessmentDto } from '../types';
import { measureRows } from '../utils/assessment';
import { DefinitionList } from './DefinitionList';
import { ScoreBreakdown } from './ScoreBreakdown';
import { SentenceList } from './SentenceList';
import { TokenStatusBadge } from './TokenStatusBadge';

export interface AssessmentPanelProps {
  /** null: no verdict yet (the first one comes about 70 seconds after the creation). */
  assessment: AssessmentDto | null;
}

export function AssessmentPanel({ assessment }: AssessmentPanelProps) {
  if (assessment === null) return <p className="st-overline">Aucune analyse pour l'instant.</p>;
  return (
    <Stack spacing={2}>
      <div>
        <TokenStatusBadge status={assessment.status} />{' '}
        <Badge tone="neutral">{assessment.isFinal ? 'Dernier verdict' : 'Verdict provisoire'}</Badge>{' '}
        <span className="st-num">Analysé le {formatInstantSeconds(assessment.evaluatedAt)}</span>
      </div>
      <SentenceList title="Raisons du statut" sentences={assessment.reasons} />
      {assessment.score === null
        ? <p className="st-overline">Pas de score : le token n'a pas passé les filtres.</p>
        : <ScoreBreakdown score={assessment.score} />}
      <DefinitionList rows={measureRows(assessment.measures).map((row) => ({ ...row, value: <span className="st-num">{row.value}</span> }))} />
    </Stack>
  );
}
