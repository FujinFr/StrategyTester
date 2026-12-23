// Spec §15 main view: detected tokens, filtered by status (kept in the URL), loaded page by page.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { TokenStatusFilter } from '../components/TokenStatusFilter';
import { TokenTable } from '../components/TokenTable';
import { useStatusParam } from '../hooks/useStatusParam';
import { useTokens } from '../hooks/useTokens';
import type { TokenDto, TokenStatus } from '../types';
import { OPPORTUNITIES_PATH } from '../utils/assessment';
import { mergeTokenPages, MY_BUYS_PATH, parseStatus, type DetailLocationState } from '../utils/tokens';

export default function TokensPage() {
  const navigate: NavigateFunction = useNavigate();
  const [status, setStatus]: [TokenStatus | undefined, (next: TokenStatus | undefined) => void] = useStatusParam(parseStatus);
  const query = useTokens(status);
  const tokens: TokenDto[] = useMemo(() => mergeTokenPages(query.data?.pages ?? []), [query.data]);

  /** The detail page learns which filtered list the user came from, to offer the way back to it. */
  function openDetail(mint: string) {
    const state: DetailLocationState = { status };
    void navigate(`/memecoin/tokens/${encodeURIComponent(mint)}`, { state });
  }

  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Tokens" subtitle="Les tokens Pump.fun détectés, du plus récent au plus ancien."
        actions={(
          <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <TokenStatusFilter value={status} onChange={setStatus} />
            <Button variant="ghost" onClick={() => void navigate(OPPORTUNITIES_PATH)}>Opportunités →</Button>
            <Button variant="ghost" onClick={() => void navigate(MY_BUYS_PATH)}>Mes achats →</Button>
          </Stack>
        )} />
      <Loader active={query.isPending} label="Chargement des tokens" />
      {query.isError && <HttpErrorMessage error={query.error} />}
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
