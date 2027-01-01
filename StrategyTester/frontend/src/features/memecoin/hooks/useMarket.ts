// TanStack Query hooks of the market as a whole.
import { useQuery } from '@tanstack/react-query';
import { fetchMarketHype, fetchMetas } from '../api/memecoin.api';
import type { MetaWindow } from '../types';
import { isNotComputed } from '../utils/pages';
import { IDLE_REFRESH_MS, waitAtLeast } from '../utils/tokens';

const METAS_REFRESH_MS = 300_000;

/** Asks again by itself. A 404 (nothing computed yet) is an answer, not a failure: it is not retried at once. */
export function useMarketHype() {
  return useQuery({
    queryKey: ['memecoin', 'market-hype'],
    queryFn: fetchMarketHype,
    staleTime: IDLE_REFRESH_MS,
    retry: (failures, error) => !isNotComputed(error) && failures < 3,
    refetchInterval: ({ state }) => waitAtLeast(state.error, 2 * IDLE_REFRESH_MS), // every minute: the worker writes a report every 5
  });
}

/** The API counts again every 5 minutes: asking more often would bring the same answer. */
export function useMetas(hours: MetaWindow) {
  return useQuery({
    queryKey: ['memecoin', 'metas', hours],
    queryFn: () => fetchMetas(hours),
    staleTime: METAS_REFRESH_MS,
    refetchInterval: ({ state }) => waitAtLeast(state.error, METAS_REFRESH_MS),
  });
}
