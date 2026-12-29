// The cache of the API calls: https://tanstack.com/query/latest/docs/framework/react/overview
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { HttpError, shouldRetryRequest } from '@/common/api/http';
import { SESSION_KEY } from '@/features/account/hooks/useSession';

export function createQueryClient(): QueryClient {
  /** An API refused the session (expired, signed out elsewhere): ask who is signed in, the guard does the rest. */
  const onError = (error: unknown): void => {
    if (error instanceof HttpError && error.status === 401) void client.invalidateQueries({ queryKey: SESSION_KEY });
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: { queries: { retry: shouldRetryRequest } },
  });
  return client;
}
