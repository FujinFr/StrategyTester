// useOpenInterest — the recorded open positions of a coin. The server adds one point an hour.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchOpenInterest } from '../api/client';
import type { OpenInterestHistory } from '../types';

export function useOpenInterest(coin: string): UseQueryResult<OpenInterestHistory> {
  return useQuery({ queryKey: ['backtest', 'open-interest', coin], queryFn: () => fetchOpenInterest(coin), staleTime: 300_000, refetchOnWindowFocus: false });
}
