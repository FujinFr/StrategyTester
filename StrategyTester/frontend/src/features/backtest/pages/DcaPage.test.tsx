import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/common/api/http';
import * as api from '../api/client';
import type { DcaResponse } from '../types';
import DcaPage from './DcaPage';

vi.mock('../api/client');
vi.mock('@/common/components', async (original) => ({ ...(await original<typeof import('@/common/components')>()), TimeSeriesChart: () => null }));
const runDca = vi.mocked(api.runDca);

const RESULT: DcaResponse = {
  invested: 300, purchases: 3, curve: [{ time: 0, invested: 100, value: 99 }],
  plan: { finalValue: 330, totalReturnPct: 10, annualReturnPct: 25, worstLossPct: 4, averagePrice: 0.0000123456 },
  lumpSum: { finalValue: 270, totalReturnPct: -10, annualReturnPct: null, worstLossPct: 30, averagePrice: 1234.5 },
  funding: { strategy: { paid: 3, totalReturnPct: 9 }, buyAndHold: { paid: 6, totalReturnPct: -12 }, error: null },
};

function renderPage() {
  render(<QueryClientProvider client={new QueryClient()}><DcaPage /></QueryClientProvider>);
  return userEvent.setup();
}
const button = () => screen.getByRole('button', { name: 'See the result' });
const rowTexts = async () => within(await screen.findByRole('table', { name: 'Result by way to buy' })).getAllByRole('row').slice(1)
  .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

beforeEach(() => { runDca.mockReset().mockResolvedValue(RESULT); });

describe('DcaPage', () => {
  it('sends the chosen amount and pace, and shows both ways to buy', async () => {
    const user = renderPage();
    expect(screen.queryByLabelText(/initial capital/i)).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText(/amount per purchase/i));
    await user.type(screen.getByLabelText(/amount per purchase/i), '250');
    await user.click(screen.getByRole('combobox', { name: 'Pace' }));
    await user.click(screen.getByRole('option', { name: 'Every 30 days' }));
    await user.click(button());

    expect(await rowTexts()).toEqual([
      ['Little by little', '330.00', '10.00%', '9.00%', '25.00%', '4.00%', '0.00001235'],
      ['All on the first day', '270.00', '-10.00%', '-12.00%', '—', '30.00%', '1,234.50'],
    ]);
    expect(runDca.mock.calls[0]![0]).toMatchObject({ coin: 'BTC', amount: 250, everyDays: 30 });
    expect(runDca.mock.calls[0]![0]).not.toHaveProperty('initialCapital');
    expect(screen.getByText(/gave 60.00 more/)).toBeInTheDocument();
    expect(screen.getByText('3 purchases')).toBeInTheDocument();
  });

  it('says why the funding is missing', async () => {
    runDca.mockResolvedValue({ ...RESULT, funding: { strategy: null, buyAndHold: null, error: 'No history.' } });
    await renderPage().click(button());
    expect(await screen.findByText('Funding not counted. No history.')).toBeInTheDocument();
    expect((await rowTexts()).map((cells) => cells[3])).toEqual(['—', '—']);
  });

  it('sends nothing without an amount', async () => {
    const user = renderPage();
    await user.clear(screen.getByLabelText(/amount per purchase/i));
    await user.click(button());
    expect(screen.getByText('The amount must be above zero.')).toBeInTheDocument();
    expect(runDca).not.toHaveBeenCalled();
  });

  it('shows a targeted message when the request fails', async () => {
    runDca.mockRejectedValue(new HttpError(503, ''));
    await renderPage().click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable/i);
  });
});
