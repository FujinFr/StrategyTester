// MarketHypePanel — how hot the memecoin market is: a score out of 100, and what each measure brings to it.
import { LinearProgress, Stack } from '@mui/material';
import { Card } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import type { HypeDto, HypePartDto } from '../types';
import { isStale } from '../utils/tokens';
import { DataFreshnessBadge } from './DataFreshnessBadge';
import { SentenceList } from './SentenceList';

/** The worker writes a report every 5 minutes: past 15, several are missing. */
const MAX_REPORT_AGE_MS = 15 * 60_000;

export interface MarketHypePanelProps {
  /** null: no report was ever computed. */
  hype: HypeDto | null;
  /** Epoch ms of the last request, failed or not: tells the age of the report without a running clock. */
  checkedAt: number;
}

export function MarketHypePanel({ hype, checkedAt }: MarketHypePanelProps) {
  return (
    <Card title="Market hype">
      {hype === null ? <p>Not measured yet: the worker has not written any report.</p> : <Report hype={hype} checkedAt={checkedAt} />}
    </Card>
  );
}

function Report({ hype, checkedAt }: { hype: HypeDto; checkedAt: number }) {
  return (
    <Stack spacing={2}>
      <div>
        <span className="st-num">Measured on {formatInstant(hype.computedAt)}</span> (local time){' '}
        <DataFreshnessBadge stale={isStale(hype.computedAt, checkedAt, MAX_REPORT_AGE_MS)} />
      </div>
      {hype.score === null ? <p>No score yet: see what is missing below.</p> : <Gauge score={hype.score} />}
      <SentenceList title="Detail" sentences={hype.parts.map(partSentence)} />
    </Stack>
  );
}

function Gauge({ score }: { score: number }) {
  return (
    <div>
      <strong className="st-num">{score} / 100</strong> ({compared(score)})
      <LinearProgress variant="determinate" value={score} aria-label="Market hype" sx={{ mt: 0.5, height: 8, borderRadius: 4 }} />
    </div>
  );
}

/** 50 is a usual market; up to 10 points above or below it is still usual. */
function compared(score: number): string {
  if (score > 60) return 'busier than usual: 50 is a usual market';
  return score < 40 ? 'quieter than usual: 50 is a usual market' : 'close to a usual market, which is 50';
}

function partSentence({ text, points, max }: HypePartDto): string {
  return `${text} — ${points} / ${max} points`;
}
