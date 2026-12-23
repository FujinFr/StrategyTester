// Paper portfolio (spec §15): capital and PnL, then the positions, filtered by status (kept in the URL).
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { PortfolioSummary } from '../components/PortfolioSummary';
import { PositionTable } from '../components/PositionTable';
import { StatusFilter } from '../components/StatusFilter';
import { usePortfolio, usePositions } from '../hooks/usePaper';
import { useStatusParam } from '../hooks/useStatusParam';
import { POSITION_STATUSES, type PositionDto, type PositionStatus } from '../types';
import { mergePositionPages, parsePositionStatus, PERFORMANCE_PATH, POSITION_STATUS_LABELS, type PositionLocationState } from '../utils/paper';

export default function PortfolioPage() {
  const navigate: NavigateFunction = useNavigate();
  const [status, setStatus]: [PositionStatus | undefined, (next: PositionStatus | undefined) => void] = useStatusParam(parsePositionStatus);
  const portfolio = usePortfolio();
  const positions = usePositions(status);
  const items: PositionDto[] = useMemo(() => mergePositionPages(positions.data?.pages ?? []), [positions.data]);

  /** The detail page learns which filtered list the user came from, to offer the way back to it. */
  function openDetail(id: string) {
    const state: PositionLocationState = { status };
    void navigate(`/memecoin/positions/${encodeURIComponent(id)}`, { state });
  }

  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Portefeuille paper"
        subtitle="Positions simulées : aucun ordre réel n'est jamais envoyé."
        actions={<Button variant="ghost" onClick={() => void navigate(PERFORMANCE_PATH)}>Résultats →</Button>} />
      <Loader active={portfolio.isPending} label="Chargement du portefeuille" />
      {portfolio.isError && <HttpErrorMessage error={portfolio.error} />}
      {portfolio.data && <PortfolioSummary portfolio={portfolio.data} />}
      <Card title="Positions">
        <Stack spacing={2}>
          <StatusFilter value={status} statuses={POSITION_STATUSES} labels={POSITION_STATUS_LABELS} onChange={setStatus} />
          <Loader active={positions.isPending} label="Chargement des positions" />
          {positions.isError && <HttpErrorMessage error={positions.error} />}
          {positions.data && (
            <>
              <PositionTable positions={items} onSelect={openDetail} />
              <LoadMoreButton key={status ?? 'all'} label="Charger plus" loading={positions.isFetchingNextPage}
                hasMore={positions.hasNextPage} endMessage="Toutes les positions sont chargées." onClick={() => void positions.fetchNextPage()} />
            </>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}
