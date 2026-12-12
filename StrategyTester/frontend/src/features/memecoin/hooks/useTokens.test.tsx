import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTokenHistory } from '../api/memecoin.api';
import { useTokenHistory } from './useTokens';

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
