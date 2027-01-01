import { chat } from '../../../src/integrations/ollama/POST/api/chat';
import { OllamaRequestError } from '../../../src/integrations/ollama/errors/ollama.errors';
import { IntegrationRequestError } from '../../../src/integrations/common/errors/integration.errors';

const BASE = 'http://ollama.test:11434';
const TIMEOUT_MS = 1_000;
const req = {
  model: 'm',
  messages: [{ role: 'user' as const, content: 'hi' }],
  format: { type: 'object' },
};

function mockFetch(res: Partial<Response> & { json?: () => Promise<unknown> }): jest.SpyInstance {
  return jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, ...res } as Response);
}

afterEach(() => jest.restoreAllMocks());

describe('chat (POST /api/chat)', () => {
  it('POSTs the request to <base>/api/chat, non-streaming, temperature 0, with a context that holds the schema and the answer', async () => {
    const spy = mockFetch({ json: async () => ({ message: { role: 'assistant', content: '{}' }, done: true }) });
    await chat(BASE, req, TIMEOUT_MS);
    const [url, init] = spy.mock.calls[0];
    expect(String(url)).toBe(`${BASE}/api/chat`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toMatchObject({ ...req, stream: false, options: { temperature: 0, num_ctx: 16_384 } });
  });

  it('asks a reasoning model not to think, at the top level of the body (not in the options)', async () => {
    const spy = mockFetch({ json: async () => ({ message: { role: 'assistant', content: '{}' }, done: true }) });
    await chat(BASE, req, TIMEOUT_MS);
    const body = JSON.parse(spy.mock.calls[0][1].body);
    expect(body.think).toBe(false);
    expect(body.options).not.toHaveProperty('think');
  });

  it.each(['', '{"version":1,"lo'])('throws OllamaRequestError when the token limit cut the answer (%j)', async (content) => {
    mockFetch({ json: async () => ({ message: { role: 'assistant', content }, done: true, done_reason: 'length' }) });
    await expect(chat(BASE, req, TIMEOUT_MS)).rejects.toThrow(/cut short/);
  });

  it('accepts an answer that ended by itself', async () => {
    mockFetch({ json: async () => ({ message: { role: 'assistant', content: '{}' }, done: true, done_reason: 'stop' }) });
    await expect(chat(BASE, req, TIMEOUT_MS)).resolves.toBe('{}');
  });

  it('returns the assistant message content', async () => {
    mockFetch({ json: async () => ({ message: { role: 'assistant', content: '{"a":1}' }, done: true }) });
    await expect(chat(BASE, req, TIMEOUT_MS)).resolves.toBe('{"a":1}');
  });

  it('throws OllamaRequestError on a non-2xx status', async () => {
    mockFetch({ ok: false, status: 404 });
    await expect(chat(BASE, req, TIMEOUT_MS)).rejects.toBeInstanceOf(OllamaRequestError);
  });

  it('throws OllamaRequestError when the network fails', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(chat(BASE, req, TIMEOUT_MS)).rejects.toBeInstanceOf(OllamaRequestError);
  });

  it('throws an IntegrationRequestError on an unexpected body shape', async () => {
    mockFetch({ json: async () => ({ nope: true }) });
    await expect(chat(BASE, req, TIMEOUT_MS)).rejects.toBeInstanceOf(IntegrationRequestError);
  });
});
