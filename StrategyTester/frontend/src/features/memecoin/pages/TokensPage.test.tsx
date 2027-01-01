import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import type { TokenDto, TokenPageDto, TokenStatus } from '../types';
import TokensPage from './TokensPage';

vi.mock('../api/memecoin.api');
const fetchTokens = vi.mocked(api.fetchTokens);

const token = (n: number, status: TokenStatus = 'watched'): TokenDto => ({
  mint: `Mint${n}`, name: `Name ${n}`, symbol: `SYM${n}`, creator: 'creator', createdAt: '2026-12-01T10:00:00.000Z', status,
});
const page = (items: TokenDto[], nextCursor: string | null = null): TokenPageDto => ({ items, nextCursor });

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname + location.search}</output>;
}

function DetailStub() {
  const location = useLocation();
  const { mint } = useParams();
  return (
    <>
      <pre data-testid="detail-state">{JSON.stringify(location.state)}</pre>
      <output data-testid="detail-mint">{`${mint ?? ''}|${location.search}`}</output>
    </>
  );
}

function renderPage(url = '/memecoin') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes>
          <Route path="/memecoin" element={<TokensPage />} />
          <Route path="/memecoin/tokens/:mint" element={<DetailStub />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rowsOf = () => within(screen.getByRole('table', { name: 'Tokens' })).getAllByRole('row').slice(1);

// braces: a function returned by beforeEach is run by vitest as a cleanup hook (mockReset() returns the mock itself)
beforeEach(() => {
  fetchTokens.mockReset();
});

describe('TokensPage', () => {
  it('shows a loader, then one row per token', async () => {
    fetchTokens.mockResolvedValue(page([token(1), token(2)]));
    renderPage();
    expect(screen.getByRole('progressbar', { name: /loading the tokens/i })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Tokens' })).toBeInTheDocument();
    expect(rowsOf()).toHaveLength(2);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(fetchTokens).toHaveBeenCalledWith({ status: undefined, cursor: undefined });
  });

  it('empty: says so, no "Load more"', async () => {
    fetchTokens.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText(/no token here yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('error: the message goes through ErrorMessage (role=alert), no table', async () => {
    fetchTokens.mockRejectedValue(new HttpError(503, JSON.stringify({ detail: 'database down' })));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('database down');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('"Load more" asks for the next cursor, appends the rows and disappears on the last page', async () => {
    fetchTokens
      .mockResolvedValueOnce(page([token(1), token(2)], 'cursor-1'))
      .mockResolvedValueOnce(page([token(3)], null));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table', { name: 'Tokens' });
    expect(rowsOf()).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /load more/i }));
    await waitFor(() => expect(rowsOf()).toHaveLength(3));
    expect(fetchTokens).toHaveBeenLastCalledWith({ status: undefined, cursor: 'cursor-1' });
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('a token present in two pages is shown once', async () => {
    fetchTokens
      .mockResolvedValueOnce(page([token(1), token(2)], 'c'))
      .mockResolvedValueOnce(page([token(2), token(3)], null));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table', { name: 'Tokens' });
    await user.click(screen.getByRole('button', { name: /load more/i }));
    await waitFor(() => expect(rowsOf()).toHaveLength(3));
    expect(screen.getAllByText('SYM2')).toHaveLength(1);
  });

  it('the button is inactive while the next page loads (no double request)', async () => {
    let release: (value: TokenPageDto) => void = () => undefined;
    fetchTokens
      .mockResolvedValueOnce(page([token(1)], 'c'))
      .mockReturnValueOnce(new Promise<TokenPageDto>((resolve) => { release = resolve; }));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table', { name: 'Tokens' });
    await user.click(screen.getByRole('button', { name: /load more/i }));
    const loading = await screen.findByRole('button', { name: /loading/i });
    expect(loading).toHaveAttribute('aria-disabled', 'true');
    await user.click(loading);
    expect(fetchTokens).toHaveBeenCalledTimes(2);
    release(page([token(2)], null));
    await waitFor(() => expect(rowsOf()).toHaveLength(2));
  });

  it('a failing "Load more" shows the error and keeps the rows already loaded', async () => {
    fetchTokens
      .mockResolvedValueOnce(page([token(1)], 'c'))
      .mockRejectedValueOnce(new HttpError(500, 'boom'));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table', { name: 'Tokens' });
    await user.click(screen.getByRole('button', { name: /load more/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error (500)');
    expect(rowsOf()).toHaveLength(1);
  });

  it('the status filter is read from the URL, sent to the API and written back to the URL', async () => {
    fetchTokens.mockImplementation(({ status } = {}) => Promise.resolve(page([token(status === 'rejected' ? 9 : 1, status)])));
    const user = userEvent.setup();
    renderPage('/memecoin?status=quarantined');
    await screen.findByRole('table', { name: 'Tokens' });
    expect(screen.getByLabelText('Status')).toHaveValue('quarantined');
    expect(fetchTokens).toHaveBeenCalledWith({ status: 'quarantined', cursor: undefined });

    await user.selectOptions(screen.getByLabelText('Status'), 'rejected');
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin?status=rejected');
    expect(await screen.findByText('SYM9')).toBeInTheDocument();
    expect(fetchTokens).toHaveBeenLastCalledWith({ status: 'rejected', cursor: undefined });

    await user.selectOptions(screen.getByLabelText('Status'), 'All');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/memecoin$/);
    expect(await screen.findByText('SYM1')).toBeInTheDocument();
  });

  it('changing the filter restarts at the first page (the old cursor is not reused)', async () => {
    fetchTokens
      .mockResolvedValueOnce(page([token(1)], 'cursor-of-all'))
      .mockResolvedValueOnce(page([token(2, 'rejected')], null));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table', { name: 'Tokens' });
    await user.selectOptions(screen.getByLabelText('Status'), 'rejected');
    await screen.findByText('SYM2');
    expect(fetchTokens).toHaveBeenLastCalledWith({ status: 'rejected', cursor: undefined });
    expect(screen.queryByText('SYM1')).not.toBeInTheDocument();
  });

  it('an unknown status in the URL means no filter (and is not sent to the API)', async () => {
    fetchTokens.mockResolvedValue(page([token(1)]));
    renderPage('/memecoin?status=hacked');
    await screen.findByRole('table', { name: 'Tokens' });
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(fetchTokens).toHaveBeenCalledWith({ status: undefined, cursor: undefined });
  });

  it('the age of a token grows on screen, and new tokens appear by themselves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const createdAt = new Date(Date.now() - 20_000).toISOString();
      fetchTokens.mockResolvedValueOnce(page([{ ...token(1), createdAt }])).mockResolvedValue(page([{ ...token(2), createdAt }, { ...token(1), createdAt }]));
      renderPage();
      expect(await screen.findByText('20 s ago')).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await screen.findByText(/^2[5-7] s ago$/)).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(30_000);
      await waitFor(() => expect(rowsOf()).toHaveLength(2));
    } finally {
      vi.useRealTimers();
    }
  });

  it('clicking a token opens its detail page', async () => {
    fetchTokens.mockResolvedValue(page([token(7)]));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'SYM7' }));
    expect(await screen.findByTestId('detail-state')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/tokens/Mint7');
  });

  it('the mint is encoded in the detail URL', async () => {
    fetchTokens.mockResolvedValue(page([{ ...token(8), mint: 'a?b' }]));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'SYM8' }));
    // encoded: "?" stays part of the mint (unencoded, it would open a query string)
    expect(await screen.findByTestId('detail-mint')).toHaveTextContent('a?b|');
  });

  it('the detail page is told which filtered list to go back to', async () => {
    fetchTokens.mockResolvedValue(page([token(7, 'rejected')]));
    const user = userEvent.setup();
    renderPage('/memecoin?status=rejected');
    await user.click(await screen.findByRole('button', { name: 'SYM7' }));
    expect(await screen.findByTestId('detail-state')).toHaveTextContent('{"status":"rejected"}');
  });
});
