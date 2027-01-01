import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/memecoin.api';
import { METAS } from '../utils/metas.fixtures';
import { backLink } from '../utils/tokens';
import MetasPage from './MetasPage';

vi.mock('../api/memecoin.api');
const fetchMetas = vi.mocked(api.fetchMetas);

function Where() {
  const { pathname, search, state } = useLocation();
  return <output data-testid="where">{pathname + search} {backLink(state).path}</output>;
}

function renderPage(url = '/memecoin/metas') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes><Route path="/memecoin/metas" element={<MetasPage />} /><Route path="*" element={<p>other page</p>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// braces: a function returned to beforeEach would be run as a clean-up
beforeEach(() => { fetchMetas.mockReset().mockResolvedValue(METAS); });

describe('MetasPage', () => {
  it('shows each theme with what pumped; nothing judged is not "0"', async () => {
    renderPage();
    expect(await screen.findByRole('row', { name: /^frog 4 of 12 37 41 SFROG Sad Frog/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /^cat — 61 90/ })).toBeInTheDocument();
    expect(screen.getByText(/18,450 tokens created over 24 h/)).toBeInTheDocument();
    expect(fetchMetas).toHaveBeenCalledWith(24);
  });

  it('keeps the hours in the URL, and the way back from a token', async () => {
    const user = userEvent.setup();
    renderPage('/memecoin/metas?hours=7');
    await user.click(screen.getByRole('button', { name: '6 h' }));
    expect(fetchMetas).toHaveBeenLastCalledWith(6);
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/metas?hours=6');
    await user.click(await screen.findByRole('button', { name: 'FROG' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/memecoin/tokens/Mint2 /memecoin/metas?hours=6');
  });

  it('shows the error of the API', async () => {
    fetchMetas.mockRejectedValue(new HttpError(503, JSON.stringify({ detail: 'database down' })));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('database down');
  });
});
