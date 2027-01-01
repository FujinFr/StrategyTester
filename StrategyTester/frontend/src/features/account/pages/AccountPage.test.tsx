import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goTo } from '../utils/go-to';
import { AccountPage } from './AccountPage';

vi.mock('../utils/go-to', () => ({ goTo: vi.fn() }));

const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const CONTACTS = [
  { handle: 'solana', label: 'Solana', createdAt: '2026-12-29T10:00:00.000Z' },
  { handle: 'pumpdotfun', label: null, createdAt: '2026-12-29T10:00:00.000Z' },
];

function renderPage({ contacts = CONTACTS, providerId = 'credential', answers = {} as Record<string, () => Response> } = {}) {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${String(input).replace('/api/accounts', '')}`;
    if (answers[call]) return answers[call]();
    if (call === 'GET /auth/get-session') return json({ user: { id: '1', email: 'ada@example.com', name: 'Ada' } });
    if (call === 'GET /auth/list-accounts') return json([{ providerId }]);
    if (call === 'GET /x-contacts') return json({ items: contacts });
    return init?.method === 'DELETE' ? json(null, 204) : json({ success: true });
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AccountPage /></MemoryRouter></QueryClientProvider>);
  const sent = (method: string, path: string) => fetchMock.mock.calls.filter(([input, init]) => (init?.method ?? 'GET') === method && input === `/api/accounts${path}`);
  return { sent, user: userEvent.setup() };
}

afterEach(() => vi.restoreAllMocks());

describe('AccountPage', () => {
  it('lists the X contacts, finds one with or without the @, removes it', async () => {
    const { sent, user } = renderPage();
    expect(await screen.findByRole('link', { name: '@solana' })).toHaveAttribute('href', 'https://x.com/solana');
    await user.type(screen.getByLabelText('Search'), '@pump');
    expect(screen.queryByRole('link', { name: '@solana' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove @pumpdotfun' }));
    await vi.waitFor(() => expect(sent('DELETE', '/x-contacts/pumpdotfun')).toHaveLength(1));
    await vi.waitFor(() => expect(sent('GET', '/x-contacts')).toHaveLength(2)); // read again
  });

  it('imports a CSV and says which lines were left out', async () => {
    const { sent, user } = renderPage({
      answers: { 'POST /x-contacts/import': () => json({ added: 2, alreadyPresent: 1, rejectedCount: 1, rejected: [{ line: 4, value: 'pas un compte' }] }) },
    });
    await user.upload(await screen.findByLabelText(/import a csv file/i), new File(['@a\n@b'], 'contacts.csv', { type: 'text/csv' }));
    expect(await screen.findByText(/2 contacts added, 1 already in the list/)).toBeInTheDocument();
    expect(screen.getByText('line 4: pas un compte')).toBeInTheDocument();
    expect(JSON.parse(String(sent('POST', '/x-contacts/import')[0]?.[1]?.body))).toEqual({ csv: '@a\n@b' });
  });

  it('an empty file is refused without being sent', async () => {
    const { sent, user } = renderPage();
    await user.upload(await screen.findByLabelText(/import a csv file/i), new File([' '], 'vide.csv', { type: 'text/csv' }));
    expect(await screen.findByText('This file is empty.')).toBeInTheDocument();
    expect(sent('POST', '/x-contacts/import')).toHaveLength(0);
  });

  it('empties the list only after a confirmation', async () => {
    const { sent, user } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Empty the list' }));
    expect(sent('DELETE', '/x-contacts')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Remove the 2 contacts' }));
    await vi.waitFor(() => expect(sent('DELETE', '/x-contacts')).toHaveLength(1));
  });

  it('deletes the account with the password, then leaves', async () => {
    const { sent, user } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    await user.type(document.getElementById('deletePassword')!, 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Delete for good' }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith('/'));
    expect(JSON.parse(String(sent('POST', '/auth/delete-user')[0]?.[1]?.body))).toEqual({ password: 'correct horse' });
  });

  it('asks no password of an account opened with Google', async () => {
    const { user } = renderPage({ providerId: 'google' });
    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });
});
