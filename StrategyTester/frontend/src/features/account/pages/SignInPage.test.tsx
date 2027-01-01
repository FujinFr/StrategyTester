import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInRoutes } from '../routes';
import { goTo } from '../utils/go-to';

vi.mock('../utils/go-to', () => ({ goTo: vi.fn() }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Answers = Record<string, () => Response>;

/** A small accounts service: `signedIn` turns true when a sign-in or a sign-up opens a session. */
function renderAt(path: string, answers: Answers = {}, methods = { google: false, apple: false, email: false }) {
  let signedIn = false;
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url: string = String(input).replace('/api/accounts', '');
    if (answers[url]) return answers[url]();
    if (url === '/sign-in-methods') return json(methods);
    if (url === '/auth/get-session') return json(signedIn ? { user: { id: '1', email: 'ada@example.com', name: 'ada' } } : null);
    signedIn = true;
    return json({ token: 't' });
  });
  const router = createMemoryRouter([...signInRoutes, { path: '*', element: <p>autre page</p> }], { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  const bodyOf = (url: string) => JSON.parse(String(fetchMock.mock.calls.find(([input]) => input === `/api/accounts${url}`)?.[1]?.body));
  return { router, client, bodyOf, user: userEvent.setup() };
}

async function fill(user: ReturnType<typeof userEvent.setup>, password = 'correct horse') {
  await user.type(await screen.findByLabelText(/email/i), 'ada@example.com');
  await user.type(screen.getByLabelText(/^password/i), password);
}

afterEach(() => vi.restoreAllMocks());

describe('SignInPage', () => {
  it('signs in, then opens the page that asked for it', async () => {
    const { router, client, bodyOf, user } = renderAt('/sign-in?next=%2Fmemecoin%2Fportfolio');
    client.setQueryData(['account', 'x-contacts'], 'read by the former user');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('autre page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/memecoin/portfolio');
    expect(client.getQueryData(['account', 'x-contacts'])).toBeUndefined();
    expect(bodyOf('/auth/sign-in/email')).toEqual({ email: 'ada@example.com', password: 'correct horse' });
  });

  it('says why the sign-in was refused, and stays there', async () => {
    const { router, user } = renderAt('/sign-in', { '/auth/sign-in/email': () => json({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'x' }, 401) });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
    expect(router.state.location.pathname).toBe('/sign-in');
  });

  it('creates an account; the return path survives the change of page', async () => {
    const { router, bodyOf, user } = renderAt('/sign-in?next=%2Faccount');
    await user.click(await screen.findByRole('button', { name: 'Create an account' }));
    expect(router.state.location.pathname).toBe('/sign-up');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByText('autre page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account');
    expect(bodyOf('/auth/sign-up/email')).toMatchObject({ email: 'ada@example.com', name: 'ada' });
  });

  it('asks to open the mailbox when the address must be confirmed', async () => {
    const { user } = renderAt('/sign-up', { '/auth/sign-up/email': () => json({ token: null }) });
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create my account' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Check your inbox');
    await user.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(/email/i)).toHaveValue('ada@example.com');
  });

  it('shows only the ways to sign in that are configured, and leaves for the page of the provider', async () => {
    const { bodyOf, user } = renderAt('/sign-in', { '/auth/sign-in/social': () => json({ url: 'https://accounts.example/o', redirect: true }) }, { google: true, apple: false, email: true });
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith('https://accounts.example/o'));
    expect(bodyOf('/auth/sign-in/social')).toMatchObject({ provider: 'google', callbackURL: 'http://localhost:3000/backtest' });
    expect(screen.queryByRole('button', { name: /apple/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forgot password' })).toBeInTheDocument();
  });
});
