// CurveHistory — the bonding curve over time, as a price or as the SOL it holds: chart (or empty message), variation, "load older" button.
// Presentational: `useCurveHistory(mint)` feeds it; `resetKey` (the mint) resets the load-more button between tokens.
import { Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useState } from 'react';
import { Badge, HttpErrorMessage, Loader, TimeSeriesChart, type TimeSeriesPoint } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import type { CurveHistoryState } from '../hooks/useTokens';
import { changePercent } from '../utils/tokens';
import { LoadMoreButton } from './LoadMoreButton';

type CurveSeries = 'prices' | 'reserves';

export interface CurveHistoryProps extends CurveHistoryState {
  resetKey: string;
}

export function CurveHistory({ isPending, error, isReady, hasMore, isFetchingMore, loadMore, resetKey, ...series }: CurveHistoryProps) {
  const [shown, setShown] = useState<CurveSeries>('prices');
  const points: TimeSeriesPoint[] = series[shown];
  return (
    <Stack spacing={2}>
      <Loader active={isPending} label="Chargement de l'historique" />
      {error != null && <HttpErrorMessage error={error} />}
      {isReady && (
        <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {/* clicking the selected button gives null: one series always stays shown */}
          <ToggleButtonGroup exclusive size="small" aria-label="Valeur affichée" value={shown}
            onChange={(_event, next: CurveSeries | null) => { if (next !== null) setShown(next); }}>
            <ToggleButton value="prices">Prix (lamports par token)</ToggleButton>
            <ToggleButton value="reserves">SOL réels</ToggleButton>
          </ToggleButtonGroup>
          <Variation percent={changePercent(points)} />
        </Stack>
      )}
      {isReady && (points.length === 0
        ? <p className="st-overline">Aucun historique pour l'instant.</p>
        : <TimeSeriesChart points={points} height={280} />)}
      {isReady && (
        <LoadMoreButton key={resetKey} label="Charger plus d'historique" loading={isFetchingMore} hasMore={hasMore}
          endMessage="Début de l'historique atteint." onClick={loadMore} />
      )}
    </Stack>
  );
}

/** Between the ends of the chart, not since the launch: older points may not be loaded, nor even recorded. */
function Variation({ percent }: { percent: number | null }) {
  if (percent === null) return null;
  const shown: number = Math.round(percent * 100) / 100 || 0; // as displayed: no red « -0,00 % »
  const sign: string = shown > 0 ? '+' : '';
  return <Badge tone={shown < 0 ? 'down' : shown > 0 ? 'up' : 'neutral'}>{`${sign}${formatPercent(shown)} sur la période affichée`}</Badge>;
}
