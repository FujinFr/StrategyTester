// Calls of /api/memecoin/*. One function per route of spec §14 / §10.6.
import { getJson, postJson } from '@/common/api/http';
import { queryString } from '@/common/api/query-string';
import type {
  HistoryOrder, HypeDto, MetasDto, MetaWindow, OpportunityPageDto, PaperStrategy, PerformanceDto, PortfolioDto, PositionDetailDto, PositionPageDto, PositionStatus, ReturnsDto, SnapshotPageDto,
  TokenCreatorDto, TokenDetailDto, TokenPageDto, TokenStatus, TweetVerificationDto, TweetVerificationListDto, WalletTradePageDto,
  WatchedWalletPageDto,
} from '../types';

const BASE = '/api/memecoin';
const HISTORY_PAGE_SIZE = 200; // the API maximum: fewer round trips for a chart

export interface PageRequest {
  /** `nextCursor` of the previous page; absent for the first one. */
  cursor?: string;
}

export function fetchTokens(request: PageRequest & { status?: TokenStatus } = {}): Promise<TokenPageDto> {
  return getJson<TokenPageDto>(`${BASE}/tokens${queryString({ status: request.status, cursor: request.cursor })}`);
}

export function fetchToken(mint: string): Promise<TokenDetailDto> {
  return getJson<TokenDetailDto>(`${BASE}/tokens/${encodeURIComponent(mint)}`);
}

/** The creator of a token and what became of their other tokens. */
export function fetchTokenCreator(mint: string): Promise<TokenCreatorDto> {
  return getJson<TokenCreatorDto>(`${BASE}/tokens/${encodeURIComponent(mint)}/creator`);
}

/** The tokens that passed the filters, latest verdict first. */
export function fetchOpportunities(request: PageRequest & { minScore?: number } = {}): Promise<OpportunityPageDto> {
  return getJson<OpportunityPageDto>(`${BASE}/opportunities${queryString({ minScore: request.minScore, cursor: request.cursor })}`);
}

/** Curve snapshots of a token, a page of 200, oldest first unless `order: 'desc'` (the API default is asc). */
export function fetchTokenHistory(mint: string, request: PageRequest & { order?: HistoryOrder } = {}): Promise<SnapshotPageDto> {
  return getJson<SnapshotPageDto>(
    `${BASE}/tokens/${encodeURIComponent(mint)}/history${queryString({ limit: HISTORY_PAGE_SIZE, order: request.order, cursor: request.cursor })}`,
  );
}

/** The tweets verified for a token, last requested first. */
export function fetchTweetVerifications(mint: string): Promise<TweetVerificationListDto> {
  return getJson<TweetVerificationListDto>(`${BASE}/tokens/${encodeURIComponent(mint)}/tweet-verifications`);
}

/** Watched wallets, newest first, removed ones included. */
export function fetchWatchedWallets(request: PageRequest = {}): Promise<WatchedWalletPageDto> {
  return getJson<WatchedWalletPageDto>(`${BASE}/watched-wallets${queryString({ cursor: request.cursor })}`);
}

/** What the watched wallets bought, newest first. */
export function fetchWalletTrades(request: PageRequest = {}): Promise<WalletTradePageDto> {
  return getJson<WalletTradePageDto>(`${BASE}/wallet-trades${queryString({ cursor: request.cursor })}`);
}

/** Asks for the check of a tweet about a token; the worker answers later, in the list above. */
export function verifyTweet(url: string, mint: string): Promise<TweetVerificationDto> {
  return postJson<TweetVerificationDto>(`${BASE}/tweets/verify`, { url, mint });
}

/** Paper positions of one strategy, newest first, optionally of one status. */
export function fetchPositions(request: PageRequest & { strategy: PaperStrategy; status?: PositionStatus }): Promise<PositionPageDto> {
  return getJson<PositionPageDto>(`${BASE}/positions${queryString({ strategy: request.strategy, status: request.status, cursor: request.cursor })}`);
}

/** One paper position with its trades (decision log). */
export function fetchPosition(id: string): Promise<PositionDetailDto> {
  return getJson<PositionDetailDto>(`${BASE}/positions/${encodeURIComponent(id)}`);
}

/** Paper capital, realised PnL and position counts of one strategy. */
export function fetchPortfolio(strategy: PaperStrategy): Promise<PortfolioDto> {
  return getJson<PortfolioDto>(`${BASE}/portfolio${queryString({ strategy })}`);
}

/** The themes of the tokens created over the last hours. */
export function fetchMetas(hours: MetaWindow): Promise<MetasDto> {
  return getJson<MetasDto>(`${BASE}/market/metas${queryString({ hours })}`);
}

/** How hot the memecoin market is; 404 until the worker computed it once. */
export function fetchMarketHype(): Promise<HypeDto> {
  return getJson<HypeDto>(`${BASE}/market/hype`);
}

/** What the price did after each verdict; 404 until the worker counted it once. */
export function fetchReturns(): Promise<ReturnsDto> {
  return getJson<ReturnsDto>(`${BASE}/market/returns`);
}

/** Results of the closed paper positions of one strategy; 404 until the worker computed them once. */
export function fetchPerformance(strategy: PaperStrategy): Promise<PerformanceDto> {
  return getJson<PerformanceDto>(`${BASE}/performance${queryString({ strategy })}`);
}
