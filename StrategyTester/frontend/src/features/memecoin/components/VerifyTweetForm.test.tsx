import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import { useTweetVerifications } from '../hooks/useTweets';
import type { TweetVerificationDto } from '../types';
import { VerifyTweetForm } from './VerifyTweetForm';

vi.mock('../api/memecoin.api');
const verifyTweet = vi.mocked(api.verifyTweet);
const fetchList = vi.mocked(api.fetchTweetVerifications);

const LINK = 'https://x.com/jack/status/20';
const verification = (over: Partial<TweetVerificationDto> = {}): TweetVerificationDto => ({
  id: '1', tweetId: '20', account: 'jack', mint: 'M', status: 'pending', verdict: null, reasons: [], author: null, postedAt: null,
  requestedAt: '2026-12-29T10:00:00.000Z', checkedAt: null, ...over,
});

function List() {
  return <p>{useTweetVerifications('M').data?.items.length ?? '?'} listed</p>;
}

function renderForm() {
  render(<QueryClientProvider client={new QueryClient()}><VerifyTweetForm mint="M" /><List /></QueryClientProvider>);
  return userEvent.setup();
}
const field = () => screen.getByRole('textbox', { name: /link of a tweet/i });

beforeEach(() => {
  verifyTweet.mockReset();
  fetchList.mockReset();
  fetchList.mockResolvedValue({ items: [] });
});

describe('VerifyTweetForm', () => {
  it('asks for the check of the link for this token, then reads the list again and empties the field', async () => {
    verifyTweet.mockResolvedValue(verification());
    const user = renderForm();
    expect(await screen.findByText('0 listed')).toBeInTheDocument();
    fetchList.mockResolvedValue({ items: [verification()] });
    await user.type(field(), ` ${LINK} {Enter}`);
    expect(await screen.findByText('1 listed')).toBeInTheDocument();
    expect(verifyTweet).toHaveBeenCalledWith(LINK, 'M');
    expect(field()).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Check asked');
  });

  it('a report served as it is does not pretend that a check has started', async () => {
    verifyTweet.mockResolvedValue(verification({ status: 'done', verdict: 'doubtful' }));
    const user = renderForm();
    await user.type(field(), `${LINK}{Enter}`);
    expect(await screen.findByText(/already checked/i)).toBeInTheDocument();
  });

  it.each([
    [new HttpError(400, ''), 'Not the link of a tweet'],
    [new HttpError(429, '', 30), 'Try again in 30 s.'],
  ])('a refusal says what to do and keeps the text (%s)', async (error, message) => {
    verifyTweet.mockRejectedValue(error);
    const user = renderForm();
    await user.type(field(), 'nope{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(field()).toHaveValue('nope');
  });
});
