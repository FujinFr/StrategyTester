// ReservesHistory — real SOL held by the bonding curve over time: chart (or empty message) + "load older" button.
// Presentational: `useReservesHistory(mint)` feeds it; `resetKey` (the mint) resets the load-more button between tokens.
import { Stack } from '@mui/material';
import { HttpErrorMessage, Loader, TimeSeriesChart } from '@/common/components';
import type { ReservesHistoryState } from '../hooks/useTokens';
import { LoadMoreButton } from './LoadMoreButton';

export interface ReservesHistoryProps extends ReservesHistoryState {
  resetKey: string;
}

export function ReservesHistory({ points, isPending, error, isReady, hasMore, isFetchingMore, loadMore, resetKey }: ReservesHistoryProps) {
  return (
    <Stack spacing={2}>
      <Loader active={isPending} label="Chargement de l'historique" />
      {error != null && <HttpErrorMessage error={error} />}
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
