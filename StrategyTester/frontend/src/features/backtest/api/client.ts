// The backtester's REST calls, all through common/api/http.ts (relative URLs, typed HttpError).
import { postJson } from '@/common/api/http';
import type { BacktestRequest, BacktestResponse, ParsedRule, RuleBacktestRequest } from '../types';

/** Voie A: predefined strategy by id. */
export function runBacktest(request: BacktestRequest): Promise<BacktestResponse> {
  return postJson<BacktestResponse>('/api/backtest', request);
}

/** Voie B: natural-language text → rule validated by the backend (local AI). */
export function parseStrategy(text: string): Promise<ParsedRule> {
  return postJson<ParsedRule>('/api/strategy/parse', { text });
}

/** Voie B: backtest of a rule (sent as JSON text; the C++ parses it). */
export function runRuleBacktest(request: RuleBacktestRequest): Promise<BacktestResponse> {
  return postJson<BacktestResponse>('/api/backtest/rule', request);
}
