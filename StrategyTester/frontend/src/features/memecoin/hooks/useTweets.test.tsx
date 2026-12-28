import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import { fetchTweetVerifications } from '../api/memecoin.api';
import type { TweetVerificationDto, TweetVerificationStatus } from '../types';
import { useTweetVerifications } from './useTweets';

vi.mock('../api/memecoin.api');
const fetchList = vi.mocked(fetchTweetVerifications);

const verification = (status: TweetVerificationStatus): TweetVerificationDto => ({
  id: '1', tweetId: '20', account: null, mint: 'M', status, verdict: null, reasons: [], author: null, postedAt: null,
  requestedAt: '2026-12-23T10:00:00.000Z', checkedAt: null,
});

function watch(enabled?: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useTweetVerifications('M', enabled), { wrapper });
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchList.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useTweetVerifications', () => {
  it('asks every 5 s while a check is under way, every 30 s once it is done', async () => {
    fetchList.mockResolvedValueOnce({ items: [verification('pending')] }).mockResolvedValue({ items: [verification('done')] });
    watch();
    await vi.advanceTimersByTimeAsync(5_500);
    expect(fetchList).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetchList).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchList).toHaveBeenCalledTimes(3);
  });

  it('stays quiet as long as the API asks for', async () => {
    fetchList.mockRejectedValue(new HttpError(429, '', 60));
    watch();
    await vi.advanceTimersByTimeAsync(55_000);
    expect(fetchList).toHaveBeenCalledTimes(1);
  });

  it('asks nothing until enabled', async () => {
    watch(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchList).not.toHaveBeenCalled();
  });
});
