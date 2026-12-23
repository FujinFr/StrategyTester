// TanStack Query hook of the watched wallets (same patterns as useTokens.ts).
import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchWatchedWallets } from '../api/memecoin.api';
import { CURSOR_PAGING } from './cursor-paging';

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
