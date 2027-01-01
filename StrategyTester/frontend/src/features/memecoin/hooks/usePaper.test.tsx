import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPosition, fetchPositions } from '../api/memecoin.api';
import { usePosition, usePositions } from './usePaper';

vi.mock('../api/memecoin.api');
const positionsApi = vi.mocked(fetchPositions);
const positionApi = vi.mocked(fetchPosition);

beforeEach(() => {
  positionsApi.mockReset();
  positionApi.mockReset();
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

describe('usePositions', () => {
  it('puts the strategy and the status in the cache key, so a filter change restarts at page 1', async () => {
    positionsApi.mockResolvedValue({ items: [], nextCursor: null });
    const { client, wrapper } = setup();
    const { result, rerender } = renderHook(({ status }: { status?: 'open' }) => usePositions('filtered', status), { wrapper, initialProps: {} });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ status: 'open' });
    await waitFor(() => expect(positionsApi).toHaveBeenCalledWith({ strategy: 'filtered', status: 'open', cursor: undefined }));
    const keys = client.getQueryCache().getAll().map((query) => query.queryKey);
    expect(keys).toContainEqual(['memecoin', 'positions', { strategy: 'filtered', status: null }]);
    expect(keys).toContainEqual(['memecoin', 'positions', { strategy: 'filtered', status: 'open' }]);
  });

  it('the next page asks for the previous page\'s cursor; null ends the list', async () => {
    positionsApi.mockResolvedValueOnce({ items: [], nextCursor: 'C1' }).mockResolvedValueOnce({ items: [], nextCursor: null });
    const { wrapper } = setup();
    const { result } = renderHook(() => usePositions('filtered'), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await result.current.fetchNextPage();
    expect(positionsApi).toHaveBeenLastCalledWith({ strategy: 'filtered', status: undefined, cursor: 'C1' });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });
});

describe('usePosition', () => {
  it('does not fetch without an id', () => {
    const { wrapper } = setup();
    renderHook(() => usePosition(''), { wrapper });
    expect(positionApi).not.toHaveBeenCalled();
  });
});
