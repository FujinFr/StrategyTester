// TanStack Query hooks: cache, loading/error states and refetch, instead of useEffect+fetch.
// Lists are cursor-paginated (useInfiniteQuery, see cursor-paging.ts).
// Doc: https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { TimeSeriesPoint } from '@/common/components';
import { fetchToken, fetchTokenHistory, fetchTokens } from '../api/memecoin.api';
import type { TokenStatus } from '../types';
import { toSolReservesSeries } from '../utils/tokens';
import { CURSOR_PAGING } from './cursor-paging';

export function useTokens(status?: TokenStatus) {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'tokens', { status: status ?? null }],
    queryFn: ({ pageParam }) => fetchTokens({ status, cursor: pageParam }),
    // an infinite query refetches every loaded page: not on each window focus
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    ...CURSOR_PAGING,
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
/** `enabled` lets a page hold the request back (e.g. until the token is known to exist). */
export function useTokenHistory(mint: string, enabled = true) {
  return useInfiniteQuery({
    // the order is part of the key: a reader of the ascending history must never be served these descending pages
    queryKey: ['memecoin', 'token-history', mint, 'desc'],
    queryFn: ({ pageParam }) => fetchTokenHistory(mint, { cursor: pageParam, order: 'desc' }),
    // snapshots are append-only: replaying every loaded page (an infinite query refetches them all) on each window focus is wasted work
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: enabled && mint !== '',
    ...CURSOR_PAGING,
  });
}

/** What the reserves chart panel shows: the history query flattened to the few fields the view needs. */
export interface ReservesHistoryState {
  /** Chronological points of the pages loaded so far. */
  points: TimeSeriesPoint[];
  isPending: boolean;
  error: unknown;
  /** True once a first page has arrived (the chart or its empty message can be drawn). */
  isReady: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  loadMore: () => void;
}

/** `useTokenHistory` + the chart series built from every loaded page (re-sorted: the pages come newest first). */
export function useReservesHistory(mint: string, enabled = true): ReservesHistoryState {
  const history = useTokenHistory(mint, enabled);
  const points: TimeSeriesPoint[] = useMemo(
    () => toSolReservesSeries(history.data?.pages.flatMap((page) => page.items) ?? []),
    [history.data],
  );
  return {
    points,
    isPending: history.isPending,
    error: history.error,
    isReady: history.data !== undefined,
    hasMore: history.hasNextPage,
    isFetchingMore: history.isFetchingNextPage,
    loadMore: () => void history.fetchNextPage(),
  };
}
