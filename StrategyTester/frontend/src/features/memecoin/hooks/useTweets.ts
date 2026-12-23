// TanStack Query hook of the verified tweets of a token (same patterns as useTokens.ts).
import { useQuery } from '@tanstack/react-query';
import { fetchTweetVerifications } from '../api/memecoin.api';
import { waitAtLeast } from '../utils/tokens';
import { verificationsRefreshInterval } from '../utils/tweets';

/** Asks again by itself, more often while a check is under way. `enabled` holds the request back until the token is known to exist. */
export function useTweetVerifications(mint: string, enabled = true) {
  return useQuery({
    queryKey: ['memecoin', 'tweet-verifications', mint],
    queryFn: () => fetchTweetVerifications(mint),
    enabled: enabled && mint !== '',
    refetchInterval: ({ state }) => waitAtLeast(state.error, verificationsRefreshInterval(state.data?.items)),
  });
}
