// TanStack Query hooks of the watched wallets and of their purchases (same patterns as useTokens.ts).
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchWalletTrades, fetchWatchedWallets } from '../api/memecoin.api';
import { IDLE_REFRESH_MS } from '../utils/tokens';
import { CURSOR_PAGING, refreshFirstPage } from './cursor-paging';

export function useWatchedWallets() {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'watched-wallets'],
    queryFn: ({ pageParam }) => fetchWatchedWallets({ cursor: pageParam }),
    // an infinite query refetches every loaded page: not on each window focus
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    ...CURSOR_PAGING,
  });
}

/** A purchase can come at any time: asks again by itself. */
export function useWalletTrades() {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'wallet-trades'],
    queryFn: ({ pageParam }) => fetchWalletTrades({ cursor: pageParam }),
    staleTime: 30_000, // as above
    refetchOnWindowFocus: false,
    refetchInterval: refreshFirstPage(IDLE_REFRESH_MS),
    ...CURSOR_PAGING,
  });
}
