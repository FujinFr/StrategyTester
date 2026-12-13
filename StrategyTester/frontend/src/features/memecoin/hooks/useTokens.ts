// TanStack Query hooks: cache, loading/error states and refetch, instead of useEffect+fetch.
// Lists are cursor-paginated (useInfiniteQuery): each page asks for the previous page's `nextCursor`.
// Doc: https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { fetchToken, fetchTokenHistory, fetchTokens } from '../api/memecoin.api';
import type { TokenStatus } from '../types';

export function useTokens(status?: TokenStatus) {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'tokens', { status: status ?? null }],
    queryFn: ({ pageParam }) => fetchTokens({ status, cursor: pageParam }),
    // an infinite query refetches every loaded page: not on each window focus
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useToken(mint: string) {
  return useQuery({
    queryKey: ['memecoin', 'token', mint],
    queryFn: () => fetchToken(mint),
    enabled: mint !== '',
  });
}

/** Newest snapshots first: the first page is always "now", "Charger plus" goes back in time. */
export function useTokenHistory(mint: string) {
  return useInfiniteQuery({
    // the order is part of the key: a reader of the ascending history must never be served these descending pages
    queryKey: ['memecoin', 'token-history', mint, 'desc'],
    queryFn: ({ pageParam }) => fetchTokenHistory(mint, { cursor: pageParam, order: 'desc' }),
    // snapshots are append-only: replaying every loaded page (an infinite query refetches them all) on each window focus is wasted work
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: mint !== '',
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
