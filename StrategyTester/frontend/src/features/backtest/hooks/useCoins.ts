// useCoins — the coins that trade now; the backend itself keeps them five minutes.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchCoins } from '../api/client';
import type { CoinDto } from '../types';

export function useCoins(): UseQueryResult<CoinDto[]> {
  return useQuery({ queryKey: ['backtest', 'coins'], queryFn: fetchCoins, staleTime: 300_000, refetchOnWindowFocus: false });
}
