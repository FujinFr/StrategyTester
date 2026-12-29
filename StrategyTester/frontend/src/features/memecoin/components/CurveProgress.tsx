// CurveProgress — how far the bonding curve is from migration.
import { Box, LinearProgress } from '@mui/material';
import { formatPercent } from '@/common/utils/format';

export interface CurveProgressProps {
  /** 0..1 — share of the bonding curve already filled. */
  progress: number;
}

export function CurveProgress({ progress }: CurveProgressProps) {
  const percent: number = Math.min(Math.max(progress, 0), 1) * 100;
  return (
    <Box>
      <span>Curve filled to <span className="st-num">{formatPercent(percent, 1)}</span></span>
      <LinearProgress variant="determinate" value={percent} aria-label="Curve filling" sx={{ mt: 0.5, height: 8, borderRadius: 4 }} />
    </Box>
  );
}
