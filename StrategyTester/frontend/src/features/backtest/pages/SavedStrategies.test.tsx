// A strategy kept by the user, across the pages: saved with its rule, run from the list, changed, deleted, brought back.
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryOwnerContext } from '../context/history-owner';
import { readSaved, savedKey, writeSaved } from '../utils/saved-strategies';
import BacktesterPage from './BacktesterPage';
import PortfolioPage from './PortfolioPage';
import RuleBacktestPage from './RuleBacktestPage';

const KEY = savedKey('u1');
const rule = { version: 1, name: 'Draft', long: { type: 'gt', left: { type: 'rsi', period: 14 }, right: { type: 'const', value: 61 } } };
const mine = { name: 'Mine', rule: { ...rule, name: 'Mine' } };

function ResultsStub() {
  return <pre data-testid="state">{JSON.stringify(useLocation().state)}</pre>;
}

function renderAt(path: string, state: unknown = null, owner: string | null = 'u1') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryOwnerContext.Provider value={owner}>
        <MemoryRouter initialEntries={[{ pathname: path, state }]}>
          <Routes>
            <Route path="/backtest" element={<BacktesterPage />} />
            <Route path="/backtest/rule" element={<RuleBacktestPage />} />
            <Route path="/backtest/portfolio" element={<PortfolioPage />} />
            <Route path="/results" element={<ResultsStub />} />
          </Routes>
        </MemoryRouter>
      </HistoryOwnerContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('saved strategies', () => {
  it('saves a rule under a chosen name, then lists it with the ready-made ones', async () => {
    const user = userEvent.setup();
    const page = renderAt('/backtest/rule', { rule });
    const name = screen.getByLabelText('Name');
    expect(name).toHaveValue('Draft');
    await user.clear(name);
    expect(screen.getByRole('button', { name: 'Save it' })).toBeDisabled();
    await user.type(name, ' Mine ');
    await user.click(screen.getByRole('button', { name: 'Save it' }));
    expect(screen.getByText(/^Saved\./)).toBeInTheDocument();
    expect(readSaved(KEY)).toEqual([mine]);
    page.unmount();

    renderAt('/backtest');
    expect(screen.getByRole('radio', { name: /^Mine/ })).toBeInTheDocument();
  });

  it('says a name is taken by other conditions before replacing it', async () => {
    writeSaved(KEY, [{ name: 'Draft', rule: { ...rule, long: { type: 'obv' } } }]);
    renderAt('/backtest/rule', { rule });
    expect(screen.getByText(/already have a strategy with this name/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Replace the saved one' }));
    expect(readSaved(KEY)).toEqual([{ name: 'Draft', rule }]);
  });

  it('runs it like any other: its rule is sent, its name is on the report', async () => {
    writeSaved(KEY, [mine]);
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ metrics: {}, equity: [], trades: [] })));
    renderAt('/backtest');
    await userEvent.click(screen.getByRole('radio', { name: /^Mine/ }));
    expect(screen.queryByLabelText(/Fast average/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run the backtest' }));
    expect(JSON.parse((await screen.findByTestId('state')).textContent ?? '').tested.name).toBe('Mine');
    expect(JSON.parse(JSON.parse(String(spy.mock.calls[0]?.[1]?.body)).ruleJson)).toEqual(mine.rule);
  });

  it('opens its rule to be changed', async () => {
    writeSaved(KEY, [mine]);
    renderAt('/backtest');
    await userEvent.click(screen.getByRole('radio', { name: /^Mine/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Change its rule' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Mine');
  });

  it('deletes it, and brings it back on undo', async () => {
    writeSaved(KEY, [mine]);
    renderAt('/backtest');
    await userEvent.click(screen.getByRole('radio', { name: /^Mine/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete it' }));
    expect(readSaved(KEY)).toEqual([]);
    expect(screen.queryByRole('radio', { name: /^Mine/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(readSaved(KEY)).toEqual([mine]);
    expect(screen.queryByText(/is deleted/)).not.toBeInTheDocument();
  });

  it('can be combined with others', () => {
    writeSaved(KEY, [mine]);
    renderAt('/backtest/portfolio');
    expect(screen.getByRole('checkbox', { name: /^Mine/ })).toBeInTheDocument();
  });

  it('a browser that refuses says so; nobody signed in, nothing is offered', async () => {
    const page = renderAt('/backtest/rule', { rule });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    await userEvent.click(screen.getByRole('button', { name: 'Save it' }));
    expect(screen.getByText(/refused to keep it/)).toBeInTheDocument();
    page.unmount();
    renderAt('/backtest/rule', { rule }, null);
    expect(screen.queryByText('Keep this strategy')).not.toBeInTheDocument();
  });
});
