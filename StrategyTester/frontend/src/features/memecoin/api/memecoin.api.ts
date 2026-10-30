// Calls of /api/memecoin/*. One function per route of spec §14 / §10.6.
import { getJson, postJson } from '@/shared/api/http';
import type { TokenSummary, TokenStatus } from '../types';

const BASE = '/api/memecoin';

export function fetchTokens(status?: TokenStatus): Promise<TokenSummary[]> {
  void [getJson, BASE, status];
  throw new Error('TODO fetchTokens');
}

export function fetchToken(mint: string): Promise<TokenSummary> {
  void mint;
  throw new Error('TODO fetchToken');
}

export function verifyTweet(url: string, mint?: string): Promise<{ jobId: string }> {
  void [postJson, url, mint];
  throw new Error('TODO verifyTweet');
}

export function fetchPortfolio(): Promise<unknown> {
  throw new Error('TODO fetchPortfolio');
}

export function fetchPerformance(): Promise<unknown> {
  throw new Error('TODO fetchPerformance');
}
