// The backtester's REST calls, all through common/api/http.ts (relative URLs, typed HttpError).
import { getJson, postJson } from '@/common/api/http';
import { queryString } from '@/common/api/query-string';
import type { BacktestRequest, BacktestResponse, CoinDto, CompareRuleRequest, ComparisonResponse, DcaRequest, DcaResponse, FollowRequest, FollowResponse, OpenInterestHistory, ParsedRule, PortfolioRequest, PortfolioResponse, RuleBacktestRequest } from '../types';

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

/** The same rule on 2 to 10 coins. */
export function compareRule(request: CompareRuleRequest): Promise<ComparisonResponse> {
  return postJson<ComparisonResponse>('/api/backtest/rule/compare', request);
}

/** 2 to 10 rules on the same coin, alone and together. */
export function runPortfolio(request: PortfolioRequest): Promise<PortfolioResponse> {
  return postJson<PortfolioResponse>('/api/backtest/rule/portfolio', request);
}

/** What a rule did since an instant, up to now. */
export function followRule(request: FollowRequest): Promise<FollowResponse> {
  return postJson<FollowResponse>('/api/backtest/rule/follow', request);
}

/** The same amount put in every few days, next to the whole sum at once. */
export function runDca(request: DcaRequest): Promise<DcaResponse> {
  return postJson<DcaResponse>('/api/backtest/dca', request);
}

/** The coins that trade now, most traded first. */
export function fetchCoins(): Promise<CoinDto[]> {
  return getJson<CoinDto[]>('/api/market-data/coins');
}

/** The open positions of a coin, hour by hour, as the server recorded them. */
export function fetchOpenInterest(coin: string): Promise<OpenInterestHistory> {
  return getJson<OpenInterestHistory>(`/api/market-data/open-interest${queryString({ coin })}`);
}
