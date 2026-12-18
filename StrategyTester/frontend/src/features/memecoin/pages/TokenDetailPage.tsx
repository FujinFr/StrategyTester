// Token detail: identity, latest curve snapshot, history chart. An unknown mint is a clean 404 state.
import { Stack } from '@mui/material';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Location, NavigateFunction, Params } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { CurveSnapshotPanel } from '../components/CurveSnapshotPanel';
import { ReservesHistory } from '../components/ReservesHistory';
import { TokenInfo } from '../components/TokenInfo';
import { useReservesHistory, useToken, type ReservesHistoryState } from '../hooks/useTokens';
import { isTokenNotFound, listPath } from '../utils/tokens';

export default function TokenDetailPage() {
  const { mint = '' }: Params = useParams();
  const navigate: NavigateFunction = useNavigate();
  const location: Location = useLocation();
  const tokenQuery = useToken(mint);
  const reserves: ReservesHistoryState = useReservesHistory(mint, tokenQuery.isSuccess); // the history is asked for a token known to exist

  const backToList = () => void navigate(listPath(location.state));
  const back = <Button variant="ghost" onClick={backToList}>← Tous les tokens</Button>;
  if (tokenQuery.isError && isTokenNotFound(tokenQuery.error)) {
    return <PageHeader overline="Memecoins" title="Token introuvable" subtitle={`Aucun token ne correspond à « ${mint} ».`} actions={back} />;
  }
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title={tokenQuery.data ? tokenQuery.data.symbol : 'Token'}
        actions={back} />
      <Loader active={tokenQuery.isPending} label="Chargement du token" />
      {tokenQuery.isError && <HttpErrorMessage error={tokenQuery.error} />}
      {tokenQuery.data && (
        <>
          <Card title="Token"><TokenInfo token={tokenQuery.data} /></Card>
          <Card title="Dernier snapshot de la courbe"><CurveSnapshotPanel snapshot={tokenQuery.data.latestSnapshot} /></Card>
          <Card title="SOL réels de la courbe dans le temps"><ReservesHistory {...reserves} resetKey={mint} /></Card>
        </>
      )}
    </Stack>
  );
}
