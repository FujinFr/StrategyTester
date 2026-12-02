// The backtester's REST calls, all through shared/api/http.ts (relative URLs, typed HttpError).
import { postJson } from '@/shared/api/http';
import type { BacktestRequest, BacktestResponse } from '../types';

/** Voie A: predefined strategy by id. */
export function runBacktest(request: BacktestRequest): Promise<BacktestResponse> {
  return postJson<BacktestResponse>('/api/backtest', request);
}
