import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TweetVerificationDto } from '../types';
import { TweetVerificationTable } from './TweetVerificationTable';

const verification = (over: Partial<TweetVerificationDto>): TweetVerificationDto => ({
  id: '1', tweetId: '1541815603606036480', account: 'elonmusk', mint: 'M', status: 'done', verdict: 'doubtful',
  reasons: ['annoncé de @elonmusk, écrit par @Wikipedia'], author: 'Wikipedia', postedAt: '2022-06-28T16:07:40.105Z',
  requestedAt: '2026-12-23T10:00:00.000Z', checkedAt: '2026-12-23T10:00:02.000Z', ...over,
});
const cells = () => within(screen.getAllByRole('row')[1]!).getAllByRole('cell').map((cell) => cell.textContent);

describe('TweetVerificationTable', () => {
  it('shows the verdict, the claimed account next to the real author, and the findings', () => {
    render(<TweetVerificationTable verifications={[verification({})]} />);
    expect(cells().slice(0, 5)).toEqual([
      'Douteux', '1541815603606036480', '@elonmusk', '@Wikipedia', 'annoncé de @elonmusk, écrit par @Wikipedia',
    ]);
  });

  it('links to the tweet by its id alone, never through the claimed account', () => {
    render(<TweetVerificationTable verifications={[verification({})]} />);
    const link = screen.getByRole('link', { name: 'Ouvrir le tweet 1541815603606036480 sur X (nouvel onglet)' });
    expect(link).toHaveAttribute('href', 'https://x.com/i/status/1541815603606036480');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('a first check under way has no verdict, a new check keeps the former one', () => {
    const { rerender } = render(<TweetVerificationTable verifications={[
      verification({ status: 'pending', verdict: null, reasons: [], author: null, account: null, postedAt: null, checkedAt: null })]} />);
    expect(cells()).toEqual(['Vérification en cours', '1541815603606036480', '—', '—', '—', '—', '—']);
    rerender(<TweetVerificationTable verifications={[verification({ status: 'pending' })]} />);
    expect(cells()[0]).toBe('DouteuxVérification en cours');
  });
});
