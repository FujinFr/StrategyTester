// TanStack Query hooks of the paper-trading pages (same patterns as useTokens.ts).
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { fetchPerformance, fetchPortfolio, fetchPosition, fetchPositions } from '../api/memecoin.api';
import type { PaperStrategy, PositionStatus } from '../types';
import { isNotFound } from '../utils/pages';
import { CURSOR_PAGING } from './cursor-paging';

export function usePortfolio(strategy: PaperStrategy) {
  return useQuery({
    queryKey: ['memecoin', 'portfolio', { strategy }],
    queryFn: () => fetchPortfolio(strategy),
    staleTime: 30_000,
  });
}

/** Results of the closed positions of one strategy. A 404 (nothing computed yet) is an answer, not a failure: it is not retried. */
export function usePerformance(strategy: PaperStrategy) {
  return useQuery({
    queryKey: ['memecoin', 'performance', { strategy }],
    queryFn: () => fetchPerformance(strategy),
    staleTime: 30_000,
    retry: (failures, error) => !isNotFound(error) && failures < 3,
  });
}

/** Positions newest first; the strategy and the status are in the key, so a filter change restarts at page 1. */
export function usePositions(strategy: PaperStrategy, status?: PositionStatus) {
  return useInfiniteQuery({
    queryKey: ['memecoin', 'positions', { strategy, status: status ?? null }],
    queryFn: ({ pageParam }) => fetchPositions({ strategy, status, cursor: pageParam }),
    // an infinite query refetches every loaded page: not on each window focus
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    ...CURSOR_PAGING,
  });
}

/** One position; no staleTime on purpose: an open position may close at any time, a fresh mount refetches it. */
export function usePosition(id: string) {
  return useQuery({
    queryKey: ['memecoin', 'position-detail', id],
    queryFn: () => fetchPosition(id),
    enabled: id !== '',
  });
}
