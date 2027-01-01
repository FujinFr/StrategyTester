import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HomePage from './HomePage';
import { createQueryClient } from './query-client';

const USER = { id: '1', email: 'ada@example.com', name: 'Ada' };

function renderHome(user: typeof USER | null) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => new Response(
    JSON.stringify(String(url).endsWith('/sign-in-methods') ? { google: false, apple: false, email: false } : user && { session: {}, user }),
  ));
  render(<QueryClientProvider client={createQueryClient()}><MemoryRouter><HomePage /></MemoryRouter></QueryClientProvider>);
}

afterEach(() => vi.restoreAllMocks());

describe('HomePage', () => {
  it('signed out: leads to an account, from the top and from the form at the end', async () => {
    renderHome(null);
    expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/sign-up');
    expect(screen.getByRole('button', { name: 'Create my account' })).toBeInTheDocument();
  });

  it('signed in: leads to the two spaces, without a form', async () => {
    renderHome(USER);
    expect(await screen.findByRole('heading', { name: 'Hello Ada' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Run a backtest' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'See the memecoins' })).toHaveAttribute('href', '/memecoin');
    expect(screen.queryByRole('button', { name: 'Create my account' })).not.toBeInTheDocument();
  });

  it('tells the run with the figures of the engine', () => {
    renderHome(null);
    expect(screen.getByText(/On 22\/05\/2025 this strategy was up 24\.85%/)).toBeInTheDocument();
  });
});
