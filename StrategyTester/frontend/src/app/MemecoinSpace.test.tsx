import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as accountApi from '@/features/account/api/account.api';
import { TokenTable } from '@/features/memecoin/components/TokenTable';
import type { TokenDto } from '@/features/memecoin/types';
import { MemecoinSpace } from './MemecoinSpace';
import { createQueryClient } from './query-client';

const token = (mint: string, xHandle: string | null | undefined): TokenDto => ({
  mint, name: `Token ${mint}`, symbol: mint, creator: 'C', createdAt: '2026-12-29T10:00:00.000Z', status: 'watched', xHandle,
});
const TOKENS: TokenDto[] = [token('KNOWN', 'ada'), token('OTHER', 'eve'), token('NONE', null), token('OLD_API', undefined)];

function renderSpace() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={['/memecoin']}>
        <Routes><Route path="memecoin" element={<MemecoinSpace />}><Route index element={<TokenTable tokens={TOKENS} now={Date.parse('2026-12-29T10:01:00.000Z')} />} /></Route></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MemecoinSpace', () => {
  it('flags the tokens that name an X contact of the user, and only them', async () => {
    vi.spyOn(accountApi, 'fetchXContacts').mockResolvedValue({ items: [{ handle: 'ada', label: 'Ada', createdAt: '2026-12-29T09:00:00.000Z' }] });
    renderSpace();
    expect(await screen.findByText('Names @ada')).toBeInTheDocument();
    expect(screen.getAllByText(/^Names @/)).toHaveLength(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('contacts unavailable: the tokens are still shown, and the missing flags are said', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(accountApi, 'fetchXContacts').mockRejectedValue(new Error('down'));
    renderSpace();
    expect(screen.getByRole('button', { name: 'KNOWN' })).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(10_000); // the retries
    expect(await screen.findByRole('status')).toHaveTextContent('no token is flagged');
  });
});
