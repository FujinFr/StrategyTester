// Spec §15 main view: detected tokens, filtered by status (kept in the URL), loaded page by page.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Card, HttpErrorMessage, Loader, PageHeader, ReadingList } from '@/common/components';
import { useNow } from '@/common/hooks/useNow';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { TokenStatusFilter } from '../components/TokenStatusFilter';
import { TokenTable } from '../components/TokenTable';
import { useStatusParam } from '../hooks/useStatusParam';
import { useTokens } from '../hooks/useTokens';
import type { TokenDto, TokenStatus } from '../types';
import { STATUS_GUIDE } from '../utils/read-token';
import { LIVE_REFRESH_MS, mergeTokenPages, parseStatus, tokenPath, type DetailLocationState } from '../utils/tokens';

export default function TokensPage() {
  const navigate: NavigateFunction = useNavigate();
  const [status, setStatus]: [TokenStatus | undefined, (next: TokenStatus | undefined) => void] = useStatusParam(parseStatus);
  const now: number = useNow(LIVE_REFRESH_MS);
  const query = useTokens(status);
  const tokens: TokenDto[] = useMemo(() => mergeTokenPages(query.data?.pages ?? []), [query.data]);

  /** The detail page learns which filtered list the user came from, to offer the way back to it. */
  function openDetail(mint: string) {
    const state: DetailLocationState = { status };
    void navigate(tokenPath(mint), { state });
  }

  return (
    <Stack spacing={3}>
      <PageHeader title="New tokens" subtitle="What was just created on Pump.fun, newest first. Each one gets a verdict within minutes; open it to see why."
        actions={<TokenStatusFilter value={status} onChange={setStatus} />} />
      <Loader active={query.isPending} label="Loading the tokens" />
      {query.isError && <HttpErrorMessage error={query.error} />}
      {query.data && (
        <>
          <TokenTable tokens={tokens} now={now} onSelect={openDetail} />
          <LoadMoreButton key={status ?? 'all'} label="Load more" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
            endMessage="All the tokens are loaded." onClick={() => void query.fetchNextPage()} />
        </>
      )}
      <Card title="What the statuses mean"><ReadingList readings={STATUS_GUIDE} /></Card>
    </Stack>
  );
}
