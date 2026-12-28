// Spec §14 /opportunities: the tokens that passed the filters, latest verdict first; refreshed by itself.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { MarketHypePanel } from '../components/MarketHypePanel';
import { OpportunityTable } from '../components/OpportunityTable';
import { StatusFilter } from '../components/StatusFilter';
import { useMarketHype } from '../hooks/useMarket';
import { useStatusParam } from '../hooks/useStatusParam';
import { useOpportunities } from '../hooks/useTokens';
import type { OpportunityDto } from '../types';
import { MIN_SCORE_LABELS, MIN_SCORES, parseMinScore, type MinScore } from '../utils/assessment';
import { isNotComputed, mergePages } from '../utils/pages';
import { TOKENS_PATH, tokenPath, type DetailLocationState } from '../utils/tokens';

export default function OpportunitiesPage() {
  const navigate: NavigateFunction = useNavigate();
  const [minScore, setMinScore]: [MinScore | undefined, (next: MinScore | undefined) => void] = useStatusParam(parseMinScore, 'minScore');
  const query = useOpportunities(minScore === undefined ? undefined : Number(minScore));
  const opportunities: OpportunityDto[] = useMemo(() => mergePages(query.data?.pages ?? [], (token) => token.mint), [query.data]);
  const openToken = (mint: string) => {
    const state: DetailLocationState = { from: 'opportunities', minScore };
    void navigate(tokenPath(mint), { state });
  };
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Opportunités"
        subtitle="Les tokens qui ont passé les filtres, du dernier analysé au plus ancien. Un score résume des mesures : ce n'est pas un conseil d'achat."
        actions={(
          <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusFilter label="Score" value={minScore} statuses={MIN_SCORES} labels={MIN_SCORE_LABELS} onChange={setMinScore} />
            <Button variant="ghost" onClick={() => void navigate(TOKENS_PATH)}>← Tous les tokens</Button>
          </Stack>
        )} />
      <MarketHype />
      <Loader active={query.isPending} label="Chargement des opportunités" />
      {query.isError && <HttpErrorMessage error={query.error} />}
      {query.data && (
        <>
          <OpportunityTable opportunities={opportunities} onSelect={openToken} />
          <LoadMoreButton key={minScore ?? 'all'} label="Charger plus" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
            endMessage="Toutes les opportunités sont chargées." onClick={() => void query.fetchNextPage()} />
        </>
      )}
    </Stack>
  );
}

/** On its own: the opportunities are shown whether the hype answers or not. */
function MarketHype() {
  const { data, error, isPending, dataUpdatedAt, errorUpdatedAt } = useMarketHype();
  if (isPending) return <Loader active label="Chargement de la hype du marché" />;
  if (data === undefined && !isNotComputed(error)) return <HttpErrorMessage error={error} />;
  return <MarketHypePanel hype={data ?? null} checkedAt={Math.max(dataUpdatedAt, errorUpdatedAt)} />;
}
