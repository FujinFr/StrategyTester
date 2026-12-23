// My buys (spec §10.6): the watched wallets for now. Their purchases come once the worker detects them, the verify-before-buy
// form once a user can be recognised without the admin token.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { WatchedWalletTable } from '../components/WatchedWalletTable';
import { useWatchedWallets } from '../hooks/useWallets';
import type { WatchedWalletDto } from '../types';
import { mergePages } from '../utils/pages';
import { listPath } from '../utils/tokens';

export default function MyBuysPage() {
  const navigate: NavigateFunction = useNavigate();
  const query = useWatchedWallets();
  const wallets: WatchedWalletDto[] = useMemo(() => mergePages(query.data?.pages ?? [], (wallet) => wallet.address), [query.data]);
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Mes achats"
        subtitle="Les portefeuilles suivis, en lecture seule. Leurs achats ne sont pas encore détectés."
        actions={<Button variant="ghost" onClick={() => void navigate(listPath(undefined))}>← Tous les tokens</Button>} />
      <Card title="Portefeuilles suivis">
        <Stack spacing={2}>
          <Loader active={query.isPending} label="Chargement des portefeuilles suivis" />
          {query.isError && <HttpErrorMessage error={query.error} />}
          {query.data && (
            <>
              <WatchedWalletTable wallets={wallets} />
              <LoadMoreButton label="Charger plus" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
                endMessage="Tous les portefeuilles sont chargés." onClick={() => void query.fetchNextPage()} />
            </>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}
