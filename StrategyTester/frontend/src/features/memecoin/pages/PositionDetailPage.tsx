// One paper position: summary, exit, decision reasons and the simulated executions. Unknown id = clean state.
import { Stack } from '@mui/material';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Location, NavigateFunction, Params } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { PositionSummary } from '../components/PositionSummary';
import { TradeTable } from '../components/TradeTable';
import { usePosition } from '../hooks/usePaper';
import { portfolioPath } from '../utils/paper';
import { isNotFound } from '../utils/pages';
import { shortAddress } from '../utils/tokens';

export default function PositionDetailPage() {
  const { id = '' }: Params = useParams();
  const navigate: NavigateFunction = useNavigate();
  const location: Location = useLocation();
  const query = usePosition(id);
  const back = <Button variant="ghost" onClick={() => void navigate(portfolioPath(location.state))}>← Portefeuille</Button>;

  if (query.isError && isNotFound(query.error)) {
    return <PageHeader overline="Memecoins" title="Position introuvable" subtitle={`Aucune position ne correspond à « ${id} ».`} actions={back} />;
  }
  return (
    <Stack spacing={3}>
      <PageHeader overline="Portefeuille paper" title={query.data ? `Position sur ${shortAddress(query.data.mint)}` : 'Position'} actions={back} />
      <Loader active={query.isPending} label="Chargement de la position" />
      {query.isError && <HttpErrorMessage error={query.error} />}
      {query.data && (
        <>
          <Card title="Résumé"><PositionSummary position={query.data} /></Card>
          <Card title="Exécutions simulées"><TradeTable trades={query.data.trades} /></Card>
        </>
      )}
    </Stack>
  );
}
