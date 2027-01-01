// Spec §14 /opportunities: the tokens that passed the filters, latest verdict first; refreshed by itself.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { useNow } from '@/common/hooks/useNow';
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
import { LIVE_REFRESH_MS, tokenPath, type DetailLocationState } from '../utils/tokens';

export default function OpportunitiesPage() {
  const navigate: NavigateFunction = useNavigate();
  const [minScore, setMinScore]: [MinScore | undefined, (next: MinScore | undefined) => void] = useStatusParam(parseMinScore, 'minScore');
  const now: number = useNow(LIVE_REFRESH_MS);
  const query = useOpportunities(minScore === undefined ? undefined : Number(minScore));
  const opportunities: OpportunityDto[] = useMemo(() => mergePages(query.data?.pages ?? [], (token) => token.mint), [query.data]);
  const openToken = (mint: string) => {
    const state: DetailLocationState = { from: 'opportunities', minScore };
    void navigate(tokenPath(mint), { state });
  };
  return (
    <Stack spacing={3}>
      <PageHeader title="Opportunities"
        subtitle="The tokens that passed the filters, latest analysis first. A score sums up measures: it is not advice to buy."
        actions={<StatusFilter label="Score" value={minScore} statuses={MIN_SCORES} labels={MIN_SCORE_LABELS} onChange={setMinScore} />} />
      <MarketHype />
      <Loader active={query.isPending} label="Loading the opportunities" />
      {query.isError && <HttpErrorMessage error={query.error} />}
      {query.data && (
        <>
          <OpportunityTable opportunities={opportunities} now={now} onSelect={openToken} />
          <LoadMoreButton key={minScore ?? 'all'} label="Load more" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
            endMessage="All the opportunities are loaded." onClick={() => void query.fetchNextPage()} />
        </>
      )}
    </Stack>
  );
}

/** On its own: the opportunities are shown whether the hype answers or not. */
function MarketHype() {
  const { data, error, isPending, dataUpdatedAt, errorUpdatedAt } = useMarketHype();
  if (isPending) return <Loader active label="Loading the market hype" />;
  if (data === undefined && !isNotComputed(error)) return <HttpErrorMessage error={error} />;
  return <MarketHypePanel hype={data ?? null} checkedAt={Math.max(dataUpdatedAt, errorUpdatedAt)} />;
}
