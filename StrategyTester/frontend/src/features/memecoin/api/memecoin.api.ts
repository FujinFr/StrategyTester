// Calls of /api/memecoin/*. One function per route of spec §14 / §10.6.
import { getJson, postJson } from '@/common/api/http';
import { queryString } from '@/common/api/query-string';
import type {
  HistoryOrder, PerformanceDto, PortfolioDto, PositionDetailDto, PositionPageDto, PositionStatus, SnapshotPageDto,
  TokenDetailDto, TokenPageDto, TokenStatus,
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

/** Curve snapshots of a token, a page of 200, oldest first unless `order: 'desc'` (the API default is asc). */
export function fetchTokenHistory(mint: string, request: PageRequest & { order?: HistoryOrder } = {}): Promise<SnapshotPageDto> {
  return getJson<SnapshotPageDto>(
    `${BASE}/tokens/${encodeURIComponent(mint)}/history${queryString({ limit: HISTORY_PAGE_SIZE, order: request.order, cursor: request.cursor })}`,
  );
}

export function verifyTweet(url: string, mint?: string): Promise<{ jobId: string }> {
  void [postJson, url, mint];
  throw new Error('TODO verifyTweet');
}

/** Paper positions, newest first, optionally of one status. */
export function fetchPositions(request: PageRequest & { status?: PositionStatus } = {}): Promise<PositionPageDto> {
  return getJson<PositionPageDto>(`${BASE}/positions${queryString({ status: request.status, cursor: request.cursor })}`);
}

/** One paper position with its trades (decision log). */
export function fetchPosition(id: string): Promise<PositionDetailDto> {
  return getJson<PositionDetailDto>(`${BASE}/positions/${encodeURIComponent(id)}`);
}

/** Paper capital, realised PnL and position counts. */
export function fetchPortfolio(): Promise<PortfolioDto> {
  return getJson<PortfolioDto>(`${BASE}/portfolio`);
}

/** Results of the closed paper positions; 404 until the worker computed them once. */
export function fetchPerformance(): Promise<PerformanceDto> {
  return getJson<PerformanceDto>(`${BASE}/performance`);
}
