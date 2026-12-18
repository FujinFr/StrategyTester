// One paper position: summary, exit, decision reasons and the simulated executions. Unknown id = clean state.
import { Link, Stack } from '@mui/material';
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Location, NavigateFunction, Params } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { formatIsoUtc, formatSol, formatTokens } from '@/common/utils/format';
import { DefinitionList, type DefinitionRow } from '../components/DefinitionList';
import { PnlBadge } from '../components/PnlBadge';
import { PositionStatusBadge } from '../components/PositionStatusBadge';
import { TradeTable } from '../components/TradeTable';
import { usePosition } from '../hooks/usePaper';
import type { PositionDetailDto } from '../types';
import { EXIT_REASON_LABELS, portfolioPath, positionPnl } from '../utils/paper';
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

function PositionSummary({ position }: { position: PositionDetailDto }) {
  const rows: DefinitionRow[] = [
    { label: 'Statut', value: <PositionStatusBadge status={position.status} /> },
    {
      label: 'Mint', address: true,
      value: <Link component={RouterLink} to={`/memecoin/tokens/${encodeURIComponent(position.mint)}`} underline="hover">{position.mint}</Link>,
    },
    { label: 'Ouverte le (UTC)', value: formatIsoUtc(position.openedAt) },
    { label: 'Clôturée le (UTC)', value: position.closedAt === null ? '—' : formatIsoUtc(position.closedAt) },
    { label: 'Mise', value: formatSol(position.entrySolLamports) },
    { label: 'Tokens', value: formatTokens(position.tokensQty) },
    { label: 'Reçu à la sortie', value: position.exitSolLamports === null ? '—' : formatSol(position.exitSolLamports) },
    { label: 'PnL', value: <PnlBadge lamports={positionPnl(position)} /> },
    { label: 'Raison de sortie', value: position.exitReason === null ? '—' : EXIT_REASON_LABELS[position.exitReason] },
    { label: 'Raisons de la décision', value: position.decisionReasons.join(' · ') || '—' },
  ];
  return <DefinitionList rows={rows} />;
}
