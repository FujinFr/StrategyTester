import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createQueryClient } from './query-client';
import { RequireSession } from './RequireSession';

const USER = { id: '1', email: 'ada@example.com', name: 'Ada' };

function renderAt(path: string, session: () => Response) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => session());
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<App />}>
            <Route index element={<p>home</p>} />
            <Route path="sign-in" element={<SignInStub />} />
            <Route element={<RequireSession />}>
              <Route path="*" element={<p>page</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const SignInStub = () => <p>sign-in form {useLocation().search}</p>;
const signedIn = () => new Response(JSON.stringify({ session: {}, user: USER }));
const signedOut = () => new Response('null');

afterEach(() => vi.restoreAllMocks());

describe('App', () => {
  it('signed in: opens the page, shows the pages of its space and lights the current one', async () => {
    renderAt('/memecoin/positions/42', signedIn);
    expect(await screen.findByText('page')).toBeInTheDocument();
    const spaces = within(screen.getByRole('navigation', { name: 'Spaces' }));
    expect(spaces.getByRole('link', { name: 'Memecoins' })).toHaveAttribute('aria-current', 'true');
    expect(spaces.getByRole('link', { name: 'Backtest' })).not.toHaveAttribute('aria-current');
    expect(spaces.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
    const tabs = within(screen.getByRole('navigation', { name: 'Memecoins' }));
    expect(tabs.getAllByRole('link')).toHaveLength(7);
    expect(tabs.getByRole('link', { current: 'page' })).toHaveTextContent('Paper portfolio');
  });

  it('signed out: goes to the sign-in page, which knows where to come back', async () => {
    renderAt('/memecoin?status=watched', signedOut);
    expect(await screen.findByText('sign-in form ?next=%2Fmemecoin%3Fstatus%3Dwatched')).toBeInTheDocument();
    expect(screen.queryByText('page')).not.toBeInTheDocument();
  });

  it('a session closed during the request (401) is a signed-out user, asked once', async () => {
    renderAt('/backtest', () => new Response('{}', { status: 401 }));
    expect(await screen.findByText(/^sign-in form/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('signed out: the bar offers to sign in, not the two spaces', async () => {
    renderAt('/', signedOut);
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Backtest' })).not.toBeInTheDocument();
  });

  it('session unknown (service down): neither the page nor the sign-in form, but the reason', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt('/backtest', () => new Response('{"detail":"database down"}', { status: 503 }));
    await vi.advanceTimersByTimeAsync(10_000); // the two retries
    expect(await screen.findByRole('alert')).toHaveTextContent('database down');
    expect(screen.queryByText('page')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
