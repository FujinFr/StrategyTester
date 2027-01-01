import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { useContext } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import * as accountApi from '@/features/account/api/account.api';
import { HistoryOwnerContext } from '@/features/backtest/context/history-owner';
import { BacktestSpace } from './BacktestSpace';
import { createQueryClient } from './query-client';

it('tells the backtest pages whose past tests to show', async () => {
  vi.spyOn(accountApi, 'fetchSession').mockResolvedValue({ id: 'u1', email: '<email>', name: 'Ada' });
  const Owner = () => <p>{`owner: ${useContext(HistoryOwnerContext)}`}</p>;
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter><Routes><Route element={<BacktestSpace />}><Route index element={<Owner />} /></Route></Routes></MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('owner: u1')).toBeInTheDocument();
});
