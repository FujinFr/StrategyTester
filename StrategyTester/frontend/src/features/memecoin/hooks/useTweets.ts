// TanStack Query hooks of the verified tweets of a token (same patterns as useTokens.ts).
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { fetchTweetVerifications, verifyTweet } from '../api/memecoin.api';
import { waitAtLeast } from '../utils/tokens';
import { verificationsRefreshInterval } from '../utils/tweets';

const verificationsKey = (mint: string): string[] => ['memecoin', 'tweet-verifications', mint];

/** Asks again by itself, more often while a check is under way. `enabled` holds the request back until the token is known to exist. */
export function useTweetVerifications(mint: string, enabled = true) {
  return useQuery({
    queryKey: verificationsKey(mint),
    queryFn: () => fetchTweetVerifications(mint),
    enabled: enabled && mint !== '',
    refetchInterval: ({ state }) => waitAtLeast(state.error, verificationsRefreshInterval(state.data?.items)),
  });
}

/** Asks for the check of a tweet; the list is then read again, and follows the check until its verdict. */
export function useVerifyTweet(mint: string) {
  const queryClient: QueryClient = useQueryClient();
  return useMutation({
    mutationFn: (url: string) => verifyTweet(url, mint),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: verificationsKey(mint) }),
  });
}
