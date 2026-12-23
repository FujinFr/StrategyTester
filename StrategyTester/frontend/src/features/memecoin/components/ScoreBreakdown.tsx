// ScoreBreakdown — total + the 4 sub-scores of spec §8, what speaks for the token, against it, and what could not be measured.
import { Box, Stack } from '@mui/material';
import { Badge, StatTile } from '@/common/components';
import type { ScoreDto, SubScoreDto } from '../types';
import { CONFIDENCE_LABELS, formatBps } from '../utils/assessment';
import { SentenceList } from './SentenceList';

export interface ScoreBreakdownProps {
  score: ScoreDto;
}

export function ScoreBreakdown({ score }: ScoreBreakdownProps) {
  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <StatTile label="Score" value={`${score.total} / 100`} hint={capHint(score)} />
        <StatTile label="Sécurité" value={points(score.security)} />
        <StatTile label="Sortie" value={points(score.exit)} hint="facilité à revendre" />
        <StatTile label="Activité" value={points(score.activity)} />
        <StatTile label="Répartition" value={points(score.distribution)} />
      </Box>
      <Box>
        <Badge tone={score.confidence === 'high' ? 'neutral' : 'warn'}>{CONFIDENCE_LABELS[score.confidence]}</Badge>{' '}
        {formatBps(score.coverageBps)} du score repose sur des mesures.
      </Box>
      <SentenceList title="Points forts" sentences={score.positives} />
      <SentenceList title="Risques" sentences={score.risks.map((risk) => (risk.isCritical ? `Critique : ${risk.text}` : risk.text))} />
      <SentenceList title="Non mesuré" sentences={score.missing} />
    </Stack>
  );
}

function points({ points: earned, max }: SubScoreDto): string {
  return `${earned} / ${max}`;
}

function capHint({ total, uncappedTotal }: ScoreDto): string | undefined {
  return uncappedTotal > total ? `${uncappedTotal} avant plafond (risque critique)` : undefined;
}
