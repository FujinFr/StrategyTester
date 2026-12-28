import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchOpportunities, fetchToken, fetchTokenHistory } from '../api/memecoin.api';
import { HttpError } from '@/common/api/http';
import { useOpportunities, useToken, useTokenHistory } from './useTokens';

vi.mock('../api/memecoin.api');
const fetchHistory = vi.mocked(fetchTokenHistory);

beforeEach(() => {
  fetchHistory.mockReset();
});

describe('useTokenHistory', () => {
  it('asks the newest first and keeps the order in its cache key, so an ascending reader never gets these pages', async () => {
    fetchHistory.mockResolvedValue({ items: [], nextCursor: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useTokenHistory('MINT1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchHistory).toHaveBeenCalledWith('MINT1', { cursor: undefined, order: 'desc' });
    const keys = client.getQueryCache().getAll().map((query) => query.queryKey);
    expect(keys).toEqual([['memecoin', 'token-history', 'MINT1', 'desc']]);
  });
});

describe('automatic refresh', () => {
  const fetchOne = vi.mocked(fetchToken);
  const page = (nextCursor: string | null) => ({ items: [], nextCursor });
  function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    fetchOne.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a token just created is asked again every 5 s', async () => {
    fetchOne.mockResolvedValue({
      mint: 'M', name: 'n', symbol: 's', creator: 'c', status: 'watched', createdAt: new Date().toISOString(), latestSnapshot: null,
    });
    renderHook(() => useToken('M'), { wrapper: setup() });
    await vi.advanceTimersByTimeAsync(10_500);
    expect(fetchOne).toHaveBeenCalledTimes(3);
  });

  it('an unknown mint is not asked again', async () => {
    fetchOne.mockRejectedValue(new HttpError(404, ''));
    renderHook(() => useToken('M'), { wrapper: setup() });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchOne).toHaveBeenCalledTimes(1);
  });

  it('the opportunities are asked again, except when the API has no such route', async () => {
    const fetchList = vi.mocked(fetchOpportunities);
    fetchList.mockReset();
    fetchList.mockResolvedValue({ items: [], nextCursor: null });
    renderHook(() => useOpportunities(), { wrapper: setup() });
    await vi.advanceTimersByTimeAsync(10_500);
    expect(fetchList).toHaveBeenCalledTimes(2);
    fetchList.mockReset();
    fetchList.mockRejectedValue(new HttpError(404, ''));
    renderHook(() => useOpportunities(65), { wrapper: setup() });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchList.mock.calls.filter(([query]) => query?.minScore === 65)).toHaveLength(1);
  });

  it('the history refreshes with one page loaded, and stops once older pages are loaded', async () => {
    fetchHistory.mockResolvedValue(page('older'));
    const { result } = renderHook(() => useTokenHistory('M', true, 5_000), { wrapper: setup() });
    await vi.advanceTimersByTimeAsync(5_500);
    expect(fetchHistory).toHaveBeenCalledTimes(2);
    void result.current.fetchNextPage();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchHistory).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchHistory).toHaveBeenCalledTimes(3);
  });
});
