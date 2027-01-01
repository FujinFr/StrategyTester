import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import BacktesterPage from './BacktesterPage';

function ResultsStub() {
  return <pre data-testid="state">{JSON.stringify(useLocation().state)}</pre>;
}

it.each([
  ['Crossover of two averages', '/api/backtest', 'Crossover of the 10 and 30 candle averages'],
  ['Calm uptrend', '/api/backtest/rule', 'Calm uptrend'],
])('runs "%s" through %s and tells the report what was tested', async (preset, url, name) => {
  const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ metrics: {}, equity: [], trades: [] })));
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/backtest']}>
      <Routes><Route path="/backtest" element={<BacktesterPage />} /><Route path="/results" element={<ResultsStub />} /></Routes>
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('radio', { name: new RegExp(`^${preset}`) }));
  expect(screen.queryAllByLabelText(/average \(candles\)/)).toHaveLength(url === '/api/backtest' ? 2 : 0);
  await user.click(screen.getByRole('button', { name: 'Run the backtest' }));
  const state = JSON.parse((await screen.findByTestId('state')).textContent ?? '');
  expect(spy.mock.calls[0]?.[0]).toBe(url);
  expect(state.tested).toMatchObject({ name, market: { coin: 'BTC' } });
});
