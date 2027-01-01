import { StrategyParseService } from '../../src/strategy/services/strategy-parse.service';
import { RuleSchemaProvider } from '../../src/strategy/providers/rule-schema.provider';
import { AiUnavailableError, RuleGenerationError } from '../../src/strategy/errors/strategy.errors';
import { MAX_PARSE_ATTEMPTS } from '../../src/strategy/strategy.constants';
import { testEnv } from '../utils/test-env';

const valid = { version: 1, long: { type: 'gt', left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } } };
const invalid = { version: 1, long: { type: 'gt', left: { type: 'sma', period: 0 }, right: { type: 'sma', period: 30 } } };

const reply = (content: string) => ({
  ok: true, status: 200,
  json: async () => ({ message: { role: 'assistant', content }, done: true }),
}) as Response;

function mockReplies(...contents: string[]): jest.SpyInstance {
  const spy = jest.spyOn(global, 'fetch');
  contents.forEach((c) => spy.mockResolvedValueOnce(reply(c)));
  return spy;
}

const sentMessages = (spy: jest.SpyInstance, call: number): { role: string; content: string }[] =>
  JSON.parse(spy.mock.calls[call][1].body).messages;

const BUDGET_MS = testEnv.STRATEGY_PARSE_TIMEOUT_SECONDS * 1000;
const service = new StrategyParseService(testEnv, new RuleSchemaProvider(testEnv));

afterEach(() => jest.restoreAllMocks());

describe('StrategyParseService.parse', () => {
  it('gives the AI 3 attempts', () => {
    expect(MAX_PARSE_ATTEMPTS).toBe(3);
  });

  it('maps a non-2xx from Ollama (e.g. model not pulled) to AiUnavailableError, without retrying', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 404 } as Response);
    await expect(service.parse('x')).rejects.toBeInstanceOf(AiUnavailableError);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('returns the rule on the first valid answer, sending the model, the schema as format and the text', async () => {
    const spy = mockReplies(JSON.stringify(valid));
    await expect(service.parse('sma 10 above sma 30 → long')).resolves.toEqual({ rule: valid, attempts: 1 });
    const body = JSON.parse(spy.mock.calls[0][1].body);
    expect(body.model).toBe('test-model');
    expect(body.format).toMatchObject({ $defs: expect.any(Object) });
    expect(body.messages[0].role).toBe('system');
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'sma 10 above sma 30 → long' });
  });

  it('repairs: sends the precise schema error back, succeeds on the 2nd attempt', async () => {
    const spy = mockReplies(JSON.stringify(invalid), JSON.stringify(valid));
    await expect(service.parse('x')).resolves.toEqual({ rule: valid, attempts: 2 });
    const second = sentMessages(spy, 1);
    expect(second.at(-2)).toEqual({ role: 'assistant', content: JSON.stringify(invalid) });
    expect(second.at(-1)?.role).toBe('user');
    expect(second.at(-1)?.content).toMatch(/\/long\/left\/period/);
  });

  it('repairs text that is not JSON at all', async () => {
    const spy = mockReplies('Sure! here is your rule', JSON.stringify(valid));
    await expect(service.parse('x')).resolves.toMatchObject({ attempts: 2 });
    expect(sentMessages(spy, 1).at(-1)?.content).toMatch(/not valid JSON/);
  });

  it(`gives up after ${MAX_PARSE_ATTEMPTS} invalid answers with RuleGenerationError carrying the last error`, async () => {
    const spy = mockReplies(...Array(MAX_PARSE_ATTEMPTS).fill(JSON.stringify(invalid)));
    const err = await service.parse('x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RuleGenerationError);
    expect((err as Error).message).toMatch(/\/long\/left\/period/);
    expect(spy).toHaveBeenCalledTimes(MAX_PARSE_ATTEMPTS);
  });

  it('repairs an answer larger than the engine accepts, without parsing it', async () => {
    mockReplies('[' + '1,'.repeat(40_000) + '1]', JSON.stringify(valid));
    await expect(service.parse('x')).resolves.toMatchObject({ attempts: 2 });
  });

  it('does not leak the internal Ollama address in the 503 message', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('connect ECONNREFUSED 10.0.0.5:11434'));
    const err = await service.parse('x').catch((e: unknown) => e);
    expect((err as Error).message).not.toMatch(/10\.0\.0\.5|11434/);
  });

  it('stops repairing once the overall deadline is spent (503, no further AI call)', async () => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const spy = jest.spyOn(global, 'fetch').mockImplementationOnce(async () => {
      clock.mockReturnValue(now + BUDGET_MS + 1);
      return reply(JSON.stringify(invalid));
    });
    await expect(service.parse('x')).rejects.toBeInstanceOf(AiUnavailableError);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('gives each AI call only the time left in the overall budget', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    jest.spyOn(global, 'fetch')
      .mockImplementationOnce(async () => {
        clock.mockReturnValue(1_000_000 + 30_000);
        return reply(JSON.stringify(invalid));
      })
      .mockResolvedValueOnce(reply(JSON.stringify(valid)));
    await service.parse('x');
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([BUDGET_MS, BUDGET_MS - 30_000]);
  });

  it('follows the budget of the env: a slow machine gets its whole time in one call', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    mockReplies(JSON.stringify(valid));
    const slow = { ...testEnv, STRATEGY_PARSE_TIMEOUT_SECONDS: 240 };
    await new StrategyParseService(slow, new RuleSchemaProvider(slow)).parse('x');
    expect(timeout).toHaveBeenCalledWith(240_000);
  });

  it('does not ask again when the token limit cut the answer', async () => {
    const spy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, status: 200, json: async () => ({ message: { role: 'assistant', content: '{"ver' }, done_reason: 'length' }),
    } as Response);
    await expect(service.parse('x')).rejects.toThrow(/cut short/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('says the AI is too slow, not unavailable, when the call runs out of time', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    await expect(service.parse('x')).rejects.toThrow(/too slow/);
  });

  it('runs one generation at a time: a concurrent call is refused with 503, then the next one works', async () => {
    let release!: (r: Response) => void;
    const spy = jest.spyOn(global, 'fetch').mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const first = service.parse('x');
    await expect(service.parse('y')).rejects.toBeInstanceOf(AiUnavailableError);
    release(reply(JSON.stringify(valid)));
    await expect(first).resolves.toMatchObject({ attempts: 1 });
    spy.mockResolvedValueOnce(reply(JSON.stringify(valid)));
    await expect(service.parse('z')).resolves.toMatchObject({ attempts: 1 });
  });

  it('releases the lock after a failure', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new TypeError('down')).mockResolvedValueOnce(reply(JSON.stringify(valid)));
    await expect(service.parse('x')).rejects.toBeInstanceOf(AiUnavailableError);
    await expect(service.parse('x')).resolves.toMatchObject({ attempts: 1 });
  });

  it('maps an unreachable Ollama to AiUnavailableError, without retrying', async () => {
    const spy = jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(service.parse('x')).rejects.toBeInstanceOf(AiUnavailableError);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
