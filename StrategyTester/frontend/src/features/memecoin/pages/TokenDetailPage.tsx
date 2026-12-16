// Token detail: identity, latest curve snapshot, history chart. An unknown mint is a clean 404 state.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Location, NavigateFunction, Params } from 'react-router-dom';
import { Button, Card, ErrorMessage, Loader, PageHeader, TimeSeriesChart, type TimeSeriesPoint } from '@/common/components';
import { errorMessage } from '@/features/backtest/utils/error-message';
import { CurveSnapshotPanel } from '../components/CurveSnapshotPanel';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { TokenInfo } from '../components/TokenInfo';
import { useToken, useTokenHistory } from '../hooks/useTokens';
import { isTokenNotFound, listPath, toSolReservesSeries } from '../utils/tokens';

export default function TokenDetailPage() {
  const { mint = '' }: Params = useParams();
  const navigate: NavigateFunction = useNavigate();
  const location: Location = useLocation();
  const tokenQuery = useToken(mint);

  const backToList = () => void navigate(listPath(location.state));
  if (tokenQuery.isError && isTokenNotFound(tokenQuery.error)) return <TokenNotFound mint={mint} onBack={backToList} />;
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title={tokenQuery.data ? tokenQuery.data.symbol : 'Token'}
        actions={<Button variant="ghost" onClick={backToList}>← Tous les tokens</Button>} />
      <Loader active={tokenQuery.isPending} label="Chargement du token" />
      <ErrorMessage message={tokenQuery.isError ? errorMessage(tokenQuery.error) : null} />
      {tokenQuery.data && (
        <>
          <Card title="Token"><TokenInfo token={tokenQuery.data} /></Card>
          <Card title="Dernier snapshot de la courbe"><CurveSnapshotPanel snapshot={tokenQuery.data.latestSnapshot} /></Card>
          <Card title="SOL réels de la courbe dans le temps"><ReservesHistory mint={mint} /></Card>
        </>
      )}
    </Stack>
  );
}

function ReservesHistory({ mint }: { mint: string }) {
  const history = useTokenHistory(mint);
  const points: TimeSeriesPoint[] = useMemo(() => toSolReservesSeries(history.data?.pages.flatMap((page) => page.items) ?? []), [history.data]);
  return (
    <Stack spacing={2}>
      <Loader active={history.isPending} label="Chargement de l'historique" />
      <ErrorMessage message={history.isError ? errorMessage(history.error) : null} />
      {history.data && (points.length === 0
        ? <p className="st-overline">Aucun historique pour l'instant.</p>
        : <TimeSeriesChart points={points} height={280} />)}
      {history.data && (
        <LoadMoreButton key={mint} label="Charger plus d'historique" loading={history.isFetchingNextPage} hasMore={history.hasNextPage}
          endMessage="Début de l'historique atteint." onClick={() => void history.fetchNextPage()} />
      )}
    </Stack>
  );
}

function TokenNotFound({ mint, onBack }: { mint: string; onBack: () => void }) {
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Token introuvable" subtitle={`Aucun token ne correspond à « ${mint} ».`}
        actions={<Button onClick={onBack}>← Tous les tokens</Button>} />
    </Stack>
  );
}
