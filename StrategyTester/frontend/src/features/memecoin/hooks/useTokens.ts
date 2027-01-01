// TanStack Query hooks: cache, loading/error states and refetch, instead of useEffect+fetch.
// Lists are cursor-paginated (useInfiniteQuery, see cursor-paging.ts).
// Doc: https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { TimeSeriesPoint } from '@/common/components';
import { fetchOpportunities, fetchToken, fetchTokenCreator, fetchTokenHistory, fetchTokens } from '../api/memecoin.api';
import type { CurveSnapshotDto, TokenStatus } from '../types';
import { IDLE_REFRESH_MS, isTokenNotFound, LIVE_REFRESH_MS, refreshInterval, toPriceSeries, toSolReservesSeries, waitAtLeast } from '../utils/tokens';
import { CURSOR_PAGING, refreshFirstPage } from './cursor-paging';

/** New tokens come all the time: asks again by itself. */
export function useTokens(status?: TokenStatus) {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'tokens', { status: status ?? null }],
    queryFn: ({ pageParam }) => fetchTokens({ status, cursor: pageParam }),
    // an infinite query refetches every loaded page: not on each window focus
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchInterval: refreshFirstPage(2 * LIVE_REFRESH_MS),
    ...CURSOR_PAGING,
  });
}

/** New verdicts come all the time: asks again by itself. */
export function useOpportunities(minScore?: number) {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'opportunities', { minScore: minScore ?? null }],
    queryFn: ({ pageParam }) => fetchOpportunities({ minScore, cursor: pageParam }),
    staleTime: 30_000, // as in useTokens: coming back to the page must not replay every loaded page
    refetchOnWindowFocus: false,
    refetchInterval: refreshFirstPage(2 * LIVE_REFRESH_MS),
    ...CURSOR_PAGING,
  });
}

/** Asks again by itself, more often while the curve moves (see `refreshInterval`); an unknown mint is asked once. */
export function useToken(mint: string) {
  return useQuery({
    queryKey: ['memecoin', 'token', mint],
    queryFn: () => fetchToken(mint),
    enabled: mint !== '',
    refetchInterval: ({ state }) => (isTokenNotFound(state.error) ? false : waitAtLeast(state.error, refreshInterval(state.data, Date.now()))),
  });
}

/** The creator changes slowly: asked again every minute, as often as the worker computes. `enabled`: see `useTokenHistory`. */
export function useTokenCreator(mint: string, enabled = true) {
  return useQuery({
    queryKey: ['memecoin', 'token-creator', mint],
    queryFn: () => fetchTokenCreator(mint),
    staleTime: IDLE_REFRESH_MS,
    enabled: enabled && mint !== '',
    refetchInterval: ({ state }) => (isTokenNotFound(state.error) ? false : waitAtLeast(state.error, 2 * IDLE_REFRESH_MS)),
  });
}

/** Newest snapshots first: the first page is always "now", "Load more" goes back in time.
 * `enabled` lets a page hold the request back (e.g. until the token is known to exist).
 * `refreshMs` asks again by itself while only the first page is loaded: past that, every page would be asked again each time.
 */
export function useTokenHistory(mint: string, enabled = true, refreshMs?: number) {
  return useInfiniteQuery({
    // the order is part of the key: a reader of the ascending history must never be served these descending pages
    queryKey: ['memecoin', 'token-history', mint, 'desc'],
    queryFn: ({ pageParam }) => fetchTokenHistory(mint, { cursor: pageParam, order: 'desc' }),
    // snapshots are append-only: replaying every loaded page (an infinite query refetches them all) on each window focus is wasted work
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: enabled && mint !== '',
    refetchInterval: refreshMs === undefined ? false : refreshFirstPage(refreshMs),
    ...CURSOR_PAGING,
  });
}

/** What the chart panel shows: the history query flattened to the few fields the view needs. */
export interface CurveHistoryState {
  /** Price of one token in lamports, chronological, over the pages loaded so far. */
  prices: TimeSeriesPoint[];
  /** Real SOL held by the curve, same instants. */
  reserves: TimeSeriesPoint[];
  isPending: boolean;
  error: unknown;
  /** True once a first page has arrived (the chart or its empty message can be drawn). */
  isReady: boolean;
  hasMore: boolean;
  isFetchingMore: boolean;
  loadMore: () => void;
}

/** `useTokenHistory` + the two chart series built from every loaded page (re-sorted: the pages come newest first). */
export function useCurveHistory(mint: string, enabled = true, refreshMs?: number): CurveHistoryState {
  const history = useTokenHistory(mint, enabled, refreshMs);
  const snapshots: CurveSnapshotDto[] = useMemo(() => history.data?.pages.flatMap((page) => page.items) ?? [], [history.data]);
  const prices: TimeSeriesPoint[] = useMemo(() => toPriceSeries(snapshots), [snapshots]);
  const reserves: TimeSeriesPoint[] = useMemo(() => toSolReservesSeries(snapshots), [snapshots]);
  return {
    prices,
    reserves,
    isPending: history.isPending,
    error: history.error,
    isReady: history.data !== undefined,
    hasMore: history.hasNextPage,
    isFetchingMore: history.isFetchingNextPage,
    loadMore: () => void history.fetchNextPage(),
  };
}
