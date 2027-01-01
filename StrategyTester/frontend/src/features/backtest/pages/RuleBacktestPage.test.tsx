import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import RuleBacktestPage from './RuleBacktestPage';

const rule = { version: 1, long: { type: 'gt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } } };
const backtest = { metrics: {}, equity: [], trades: [] };

function ResultsStub() {
  return <pre data-testid="results-state">{JSON.stringify(useLocation().state)}</pre>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/backtest/rule']}>
      <Routes>
        <Route path="/backtest/rule" element={<RuleBacktestPage />} />
        <Route path="/results" element={<ResultsStub />} />
        <Route path="/backtest/:tool" element={<ResultsStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

async function translate(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/your strategy/i), 'long when sma 10 is above sma 30');
  await user.click(screen.getByRole('button', { name: /^translate/i }));
}

async function fillMarket(user: ReturnType<typeof userEvent.setup>) {
  await user.clear(screen.getByLabelText(/initial capital/i));
  await user.type(screen.getByLabelText(/initial capital/i), '10000');
}

describe('RuleBacktestPage', () => {
  it('translates the text, shows the readable rule, then runs the rule backtest and opens /results', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, { rule, attempts: 1 }))
      .mockResolvedValueOnce(json(200, backtest));
    const user = userEvent.setup();
    renderPage();

    await translate(user);
    expect(await screen.findByText('SMA(10) > SMA(30)')).toBeInTheDocument();
    expect(spy.mock.calls[0]?.[0]).toBe('/api/strategy/parse');
    expect(JSON.parse(String(spy.mock.calls[0]?.[1]?.body))).toEqual({ text: 'long when sma 10 is above sma 30' });

    await fillMarket(user);
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));

    expect(await screen.findByTestId('results-state')).toHaveTextContent('"trades":[]');
    expect(spy.mock.calls[1]?.[0]).toBe('/api/backtest/rule');
    const sent = JSON.parse(String(spy.mock.calls[1]?.[1]?.body));
    expect(JSON.parse(sent.ruleJson)).toEqual(rule);
    expect(sent).toMatchObject({ coin: 'BTC', interval: '1d', initialCapital: 10000, feeBps: 10, slippageBps: 0 });
    expect(Number.isInteger(sent.beginTime) && Number.isInteger(sent.endTime)).toBe(true);
    expect(sent.beginTime).toBeLessThan(sent.endTime);
  });

  it('does not offer to run the backtest before a rule is translated', () => {
    renderPage();
    expect(screen.queryByRole('button', { name: /run the backtest/i })).not.toBeInTheDocument();
  });

  it('shows a targeted message when the AI is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(503, { status: 503, detail: 'Local AI unavailable', engineCode: -1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Service unavailable.*Local AI unavailable/s);
  });

  it('shows the engine message when the backtest rejects the rule', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, { rule, attempts: 1 }))
      .mockResolvedValueOnce(json(400, { status: 400, detail: 'window too short', engineCode: 1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    await screen.findByText('SMA(10) > SMA(30)');
    await fillMarket(user);
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impossible value.*window too short/s);
  });

  it('shows the targeted message with the JSON path when the rule is invalid (400, engineCode 5)', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, { rule, attempts: 1 }))
      .mockResolvedValueOnce(json(400, { status: 400, detail: 'long.left.period: must be in [1, 5000], got 0', engineCode: 5 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    await screen.findByText('SMA(10) > SMA(30)');
    await fillMarket(user);
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid rule');
    expect(alert).toHaveTextContent('long.left.period: must be in [1, 5000], got 0');
  });

  it('hides the previous rule as soon as the text is edited', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { rule, attempts: 1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    await screen.findByText('SMA(10) > SMA(30)');
    await user.type(screen.getByLabelText(/your strategy/i), ' and rsi');
    expect(screen.queryByText('SMA(10) > SMA(30)')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /run the backtest/i })).not.toBeInTheDocument();
  });

  it('runs the rule corrected by the user, not the one of the AI', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, { rule, attempts: 2 }))
      .mockResolvedValueOnce(json(200, backtest));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    expect(await screen.findByText(/Corrected by the AI in 2 attempts/)).toBeInTheDocument();
    const field = screen.getByLabelText<HTMLTextAreaElement>('Rule');
    fireEvent.change(field, { target: { value: field.value.replace('30', '50') } });
    expect(screen.getByText('SMA(10) > SMA(50)')).toBeInTheDocument();
    expect(screen.queryByText(/Corrected by the AI/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));
    await screen.findByTestId('results-state');
    expect(JSON.parse(JSON.parse(String(spy.mock.calls[1]?.[1]?.body)).ruleJson).long.right.period).toBe(50);
  });

  it('works without the AI, and hides the run while the JSON is wrong', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByText(/write or correct the rule yourself/i));
    await user.click(screen.getByRole('button', { name: /start from an example/i }));
    expect(screen.getByRole('button', { name: /run the backtest/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Rule'), { target: { value: '{ "version": 1, "long": {} }' } });
    expect(screen.getByText(/^long: every/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /run the backtest/i })).not.toBeInTheDocument();
  });

  it.each([/compare several assets/i, /combine with other strategies/i, /test its robustness/i])('%s opens with the rule as corrected by the user', async (name) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { rule, attempts: 1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    const field = await screen.findByLabelText<HTMLTextAreaElement>('Rule');
    fireEvent.change(field, { target: { value: field.value.replace('30', '50') } });
    await user.click(screen.getByRole('button', { name }));
    expect(JSON.parse(screen.getByTestId('results-state').textContent ?? '').rule.long.right.period).toBe(50);
  });

  it('keeps the rule written by the user when a sentence is typed and the AI fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(503, { status: 503, detail: 'Local AI unavailable', engineCode: -1 }));
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(screen.getByLabelText('Rule'), { target: { value: JSON.stringify(rule) } });
    await translate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Local AI unavailable/);
    expect(screen.getByText('SMA(10) > SMA(30)')).toBeInTheDocument();
  });

  it('asks to rephrase when the AI produced no valid rule (422)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(422, { status: 422, detail: 'x', engineCode: -1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Rephrase your strategy/);
  });

  it('reports a network failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Server unreachable.*Failed to fetch/s);
  });

  it('does not open the results once the page has been left', async () => {
    let answer: (response: Response) => void = () => {};
    const spy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/backtest/rule']}>
        <Link to="/elsewhere">Leave</Link>
        <Routes>
          <Route path="/backtest/rule" element={<RuleBacktestPage />} />
          <Route path="/elsewhere" element={<p>Another page</p>} />
          <Route path="/results" element={<ResultsStub />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Rule'), { target: { value: JSON.stringify(rule) } });
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));
    expect(spy).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('link', { name: 'Leave' }));
    await act(async () => { answer(json(200, backtest)); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getByText('Another page')).toBeInTheDocument();
    expect(screen.queryByTestId('results-state')).not.toBeInTheDocument();
  });

  it('disables Translate while the text is blank', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /^translate/i })).toBeDisabled();
  });

  it('an empty capital is shown on the field and nothing is sent', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { rule, attempts: 1 }));
    const user = userEvent.setup();
    renderPage();
    await translate(user);
    await screen.findByText('SMA(10) > SMA(30)');
    await user.clear(screen.getByLabelText(/initial capital/i));
    await user.click(screen.getByRole('button', { name: /run the backtest/i }));
    expect(await screen.findByText(/capital must be above zero/i)).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1); // the parse only
  });
});
