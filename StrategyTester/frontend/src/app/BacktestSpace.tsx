// BacktestSpace — layout route of the backtest pages: says whose backtests are kept. `key`: another user starts from their own list.
import { Outlet } from 'react-router-dom';
import { useSession } from '@/features/account/hooks/useSession';
import { HistoryOwnerContext } from '@/features/backtest/context/history-owner';

export function BacktestSpace() {
  const userId: string | null = useSession().data?.id ?? null;
  return (
    <HistoryOwnerContext.Provider key={userId} value={userId}>
      <Outlet />
    </HistoryOwnerContext.Provider>
  );
}
