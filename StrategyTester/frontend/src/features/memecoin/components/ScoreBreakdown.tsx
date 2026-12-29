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
        <StatTile label="Safety" value={points(score.security)} />
        <StatTile label="Exit" value={points(score.exit)} hint="how easy it is to sell back" />
        <StatTile label="Activity" value={points(score.activity)} />
        <StatTile label="Distribution" value={points(score.distribution)} />
      </Box>
      <Box>
        <Badge tone={score.confidence === 'high' ? 'neutral' : 'warn'}>{CONFIDENCE_LABELS[score.confidence]}</Badge>{' '}
        {formatBps(score.coverageBps)} of the score rests on measures.
      </Box>
      <SentenceList title="Strengths" sentences={score.positives} />
      <SentenceList title="Risks" sentences={score.risks.map((risk) => (risk.isCritical ? `Critical: ${risk.text}` : risk.text))} />
      <SentenceList title="Not measured" sentences={score.missing} />
    </Stack>
  );
}

function points({ points: earned, max }: SubScoreDto): string {
  return `${earned} / ${max}`;
}

function capHint({ total, uncappedTotal }: ScoreDto): string | undefined {
  return uncappedTotal > total ? `${uncappedTotal} before the cap (critical risk)` : undefined;
}
