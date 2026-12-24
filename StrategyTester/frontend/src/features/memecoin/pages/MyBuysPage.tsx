// My buys (spec §10.6): what the watched wallets bought, then the wallets. The verify-before-buy form comes once a user can be
// recognised without the admin token.
import { Stack } from '@mui/material';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Button, Card, HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { WalletTradeTable } from '../components/WalletTradeTable';
import { WatchedWalletTable } from '../components/WatchedWalletTable';
import { useWalletTrades, useWatchedWallets } from '../hooks/useWallets';
import type { WalletTradeDto, WatchedWalletDto } from '../types';
import { mergePages } from '../utils/pages';
import { TOKENS_PATH, type DetailLocationState } from '../utils/tokens';

export default function MyBuysPage() {
  const navigate: NavigateFunction = useNavigate();
  return (
    <Stack spacing={3}>
      <PageHeader overline="Memecoins" title="Mes achats"
        subtitle="Les achats des portefeuilles suivis, en lecture seule, avec la dernière analyse de chaque token."
        actions={<Button variant="ghost" onClick={() => void navigate(TOKENS_PATH)}>← Tous les tokens</Button>} />
      <Purchases />
      <Wallets />
    </Stack>
  );
}

function Purchases() {
  const navigate: NavigateFunction = useNavigate();
  const query = useWalletTrades();
  const trades: WalletTradeDto[] = useMemo(() => mergePages(query.data?.pages ?? [], (trade) => trade.id), [query.data]);
  const openToken = (mint: string) => {
    const state: DetailLocationState = { from: 'my-buys' };
    void navigate(`${TOKENS_PATH}/tokens/${encodeURIComponent(mint)}`, { state });
  };
  return (
    <Card title="Achats détectés">
      <Stack spacing={2}>
        <Loader active={query.isPending} label="Chargement des achats" />
        {query.isError && <HttpErrorMessage error={query.error} />}
        {query.data && (
          <>
            <WalletTradeTable trades={trades} onSelect={openToken} />
            <LoadMoreButton label="Charger plus d'achats" loading={query.isFetchingNextPage} hasMore={query.hasNextPage}
              endMessage="Tous les achats sont chargés." onClick={() => void query.fetchNextPage()} />
          </>
        )}
      </Stack>
    </Card>
  );
}

function Wallets() {
  const query = useWatchedWallets();
  const wallets: WatchedWalletDto[] = useMemo(() => mergePages(query.data?.pages ?? [], (wallet) => wallet.address), [query.data]);
  return (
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
  );
}
