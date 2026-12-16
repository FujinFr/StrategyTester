// Spec §15 main view: detected tokens, filtered by status (kept in the URL), loaded page by page.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { errorMessage } from '@/features/backtest/utils/error-message';
import { TokenStatusFilter } from '../components/TokenStatusFilter';
import { TokenTable } from '../components/TokenTable';
import { useTokens } from '../hooks/useTokens';
import type { TokenDto, TokenStatus } from '../types';
import { mergeTokenPages, parseStatus } from '../utils/tokens';

export default function TokensPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const status: TokenStatus | undefined = parseStatus(searchParams.get('status'));
  const query = useTokens(status);
  const tokens: TokenDto[] = useMemo(() => mergeTokenPages(query.data?.pages ?? []), [query.data]);

  function handleStatusChange(next: TokenStatus | undefined) {
    setSearchParams(next === undefined ? {} : { status: next }, { replace: true });
  }

  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Tokens" subtitle="Les tokens Pump.fun détectés, du plus récent au plus ancien."
        actions={<TokenStatusFilter value={status} onChange={handleStatusChange} />} />
      <Loader active={query.isPending} label="Chargement des tokens" />
      <ErrorMessage message={query.isError ? errorMessage(query.error) : null} />
      {query.data && (
        <>
          <TokenTable tokens={tokens} onSelect={(mint) => void navigate(`/memecoin/tokens/${encodeURIComponent(mint)}`)} />
          {query.hasNextPage && (
            <div>
              <Button variant="ghost" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                {query.isFetchingNextPage ? 'Chargement…' : 'Charger plus'}
              </Button>
            </div>
          )}
        </>
      )}
    </Stack>
  );
}
