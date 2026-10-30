// TanStack Query hooks: cache, loading/error states and refetch, instead of useEffect+fetch.
// Doc: https://tanstack.com/query/latest/docs/framework/react/guides/queries
import { useQuery } from '@tanstack/react-query';
import { fetchToken, fetchTokens } from '../api/memecoin.api';
import type { TokenStatus } from '../types';

export function useTokens(status?: TokenStatus) {
  void [useQuery, fetchTokens, status];
  throw new Error('TODO useTokens');
}

export function useToken(mint: string) {
  void [fetchToken, mint];
  throw new Error('TODO useToken');
}
