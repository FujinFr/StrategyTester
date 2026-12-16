// Spec §15 main view: detected tokens, filtered by status (kept in the URL), loaded page by page.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { NavigateFunction, SetURLSearchParams } from 'react-router-dom';
import { ErrorMessage, Loader, PageHeader } from '@/common/components';
import { errorMessage } from '@/features/backtest/utils/error-message';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { TokenStatusFilter } from '../components/TokenStatusFilter';
import { TokenTable } from '../components/TokenTable';
import { useTokens } from '../hooks/useTokens';
import type { TokenDto, TokenStatus } from '../types';
import { mergeTokenPages, parseStatus, type DetailLocationState } from '../utils/tokens';

export default function TokensPage() {
  const navigate: NavigateFunction = useNavigate();
  const [searchParams, setSearchParams]: [URLSearchParams, SetURLSearchParams] = useSearchParams();
  const status: TokenStatus | undefined = parseStatus(searchParams.get('status'));
  const query = useTokens(status);
  const tokens: TokenDto[] = useMemo(() => mergeTokenPages(query.data?.pages ?? []), [query.data]);

  function handleStatusChange(next: TokenStatus | undefined) {
    setSearchParams(next === undefined ? {} : { status: next }, { replace: true });
  }

  /** The detail page learns which filtered list the user came from, to offer the way back to it. */
  function openDetail(mint: string) {
    const state: DetailLocationState = { status };
    void navigate(`/memecoin/tokens/${encodeURIComponent(mint)}`, { state });
  }

  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Tokens" subtitle="Les tokens Pump.fun détectés, du plus récent au plus ancien."
        actions={<TokenStatusFilter value={status} onChange={handleStatusChange} />} />
      <Loader active={query.isPending} label="Chargement des tokens" />
      <ErrorMessage message={query.isError ? errorMessage(query.error) : null} />
      {query.data && (
        <>
          <TokenTable tokens={tokens} onSelect={openDetail} />
          <LoadMoreButton key={status ?? 'all'} label="Charger plus" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
            endMessage="Tous les tokens sont chargés." onClick={() => void query.fetchNextPage()} />
        </>
      )}
    </Stack>
  );
}
