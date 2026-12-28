// TanStack Query hook of the market as a whole.
import { useQuery } from '@tanstack/react-query';
import { fetchMarketHype } from '../api/memecoin.api';
import { isNotComputed } from '../utils/pages';
import { IDLE_REFRESH_MS, waitAtLeast } from '../utils/tokens';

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
